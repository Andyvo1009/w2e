package activity

import (
	"context"
	"errors"
	"slices"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

type PostgresRepo struct {
	db *pgxpool.Pool
}

func NewPostgresRepo(db *pgxpool.Pool) *PostgresRepo {
	return &PostgresRepo{db: db}
}

// SaveReports saves the reported days that pass the abuse rules and that this device
// has not already synced for another account. It returns the current totals of all the
// reported days and the days it rejected.
//
// It keeps each device's most recently read total, so replayed and late
// submissions cannot inflate a day. Devices are reconciled by their highest total
// because they can count the same steps. Steps typed in by hand are not counted.
//
// check returns the rules a report breaks, given the device's previous report for
// that day. Broken rules are recorded as flags in the same transaction, except for
// days that count for another account.
func (r *PostgresRepo) SaveReports(
	ctx context.Context,
	userID, source, deviceID string,
	reports []Report,
	check func(report Report, previous *Report) []Rule,
) ([]DailySteps, []Rejection, error) {
	tx, err := r.db.Begin(ctx)
	if err != nil {
		return nil, nil, err
	}
	defer func() { _ = tx.Rollback(ctx) }()

	// One user's syncs run one after the other. Locking only the reports would let two of
	// them block each other, because days that are new have no row to lock yet.
	if _, err := tx.Exec(ctx, "SELECT 1 FROM users WHERE id = $1 FOR NO KEY UPDATE", userID); err != nil {
		return nil, nil, err
	}
	previous, err := lockReports(ctx, tx, userID, source, deviceID, reports)
	if err != nil {
		return nil, nil, err
	}
	broken := make(map[time.Time][]Rule, len(reports))
	impossible := make(map[time.Time]bool)
	var plausible []time.Time
	for _, report := range reports {
		broken[report.Day] = check(report, previous[report.Day])
		if slices.ContainsFunc(broken[report.Day], Rule.rejects) {
			impossible[report.Day] = true
		} else {
			plausible = append(plausible, report.Day)
		}
	}
	// Rejected totals must not claim a day, so only plausible ones do.
	owned, err := claimDays(ctx, tx, userID, deviceID, plausible)
	if err != nil {
		return nil, nil, err
	}

	var reported, days, observed, flagDays []time.Time
	var steps, flagSteps []int32
	var manual []*int32
	var flagRules []string
	var rejected []Rejection
	for _, report := range reports {
		reported = append(reported, report.Day)
		switch {
		case impossible[report.Day]:
			rejected = append(rejected, Rejection{Day: report.Day, Reason: ReasonImpossibleVolume})
		case !owned[report.Day]:
			rejected = append(rejected, Rejection{Day: report.Day, Reason: ReasonOtherAccount})
			continue
		default:
			days, steps = append(days, report.Day), append(steps, report.Steps)
			manual, observed = append(manual, report.ManualSteps), append(observed, report.ObservedAt)
		}
		for _, rule := range broken[report.Day] {
			flagDays, flagRules, flagSteps = append(flagDays, report.Day), append(flagRules, string(rule)), append(flagSteps, report.eligibleSteps())
		}
	}

	_, err = tx.Exec(ctx, `
		INSERT INTO step_reports (user_id, day, source, device_id, steps, manual_steps, observed_at)
		SELECT $1, d.day, $2, $3, d.steps, d.manual_steps, d.observed_at
		FROM unnest($4::date[], $5::integer[], $6::integer[], $7::timestamptz[]) AS d(day, steps, manual_steps, observed_at)
		ORDER BY d.day
		ON CONFLICT (user_id, day, source, device_id) DO UPDATE
		SET steps = EXCLUDED.steps, manual_steps = EXCLUDED.manual_steps,
			observed_at = EXCLUDED.observed_at, received_at = NOW()
		WHERE step_reports.observed_at < EXCLUDED.observed_at
	`, userID, source, deviceID, days, steps, manual, observed)
	if err != nil {
		return nil, nil, err
	}

	if len(flagRules) > 0 {
		_, err = tx.Exec(ctx, `
			INSERT INTO step_flags (user_id, day, rule, steps)
			SELECT $1, f.day, f.rule, f.steps
			FROM unnest($2::date[], $3::text[], $4::integer[]) AS f(day, rule, steps)
			ORDER BY f.day, f.rule
			ON CONFLICT (user_id, day, rule) DO NOTHING
		`, userID, flagDays, flagRules, flagSteps)
		if err != nil {
			return nil, nil, err
		}
	}

	rows, err := tx.Query(ctx, `
		SELECT day, MAX(steps - COALESCE(manual_steps, 0)), MAX(received_at)
		FROM step_reports
		WHERE user_id = $1 AND day = ANY($2::date[])
		GROUP BY day ORDER BY day
	`, userID, reported)
	if err != nil {
		return nil, nil, err
	}
	totals, err := pgx.CollectRows(rows, pgx.RowToStructByPos[DailySteps])
	if err != nil {
		return nil, nil, err
	}
	return totals, rejected, tx.Commit(ctx)
}

// claimDays claims each of the device's days that no account has yet, and returns the
// days that count for this account. A concurrent claim waits until the first commits.
func claimDays(ctx context.Context, tx pgx.Tx, userID, deviceID string, days []time.Time) (map[time.Time]bool, error) {
	_, err := tx.Exec(ctx, `
		INSERT INTO step_day_claims (device_id, day, user_id)
		SELECT $1, d.day, $2 FROM unnest($3::date[]) AS d(day)
		ORDER BY d.day
		ON CONFLICT (device_id, day) DO NOTHING
	`, deviceID, userID, days)
	if err != nil {
		return nil, err
	}
	rows, err := tx.Query(ctx, `
		SELECT day FROM step_day_claims
		WHERE device_id = $1 AND user_id = $2 AND day = ANY($3::date[])
	`, deviceID, userID, days)
	if err != nil {
		return nil, err
	}
	claimed, err := pgx.CollectRows(rows, pgx.RowTo[time.Time])
	if err != nil {
		return nil, err
	}
	owned := make(map[time.Time]bool, len(claimed))
	for _, day := range claimed {
		owned[day] = true
	}
	return owned, nil
}

// lockReports returns the device's stored reports for the submitted days and locks
// them, in the same day order as the later write, until tx ends.
func lockReports(ctx context.Context, tx pgx.Tx, userID, source, deviceID string, reports []Report) (map[time.Time]*Report, error) {
	days := make([]time.Time, len(reports))
	for i, report := range reports {
		days[i] = report.Day
	}
	rows, err := tx.Query(ctx, `
		SELECT day, steps, manual_steps, observed_at
		FROM step_reports
		WHERE user_id = $1 AND source = $2 AND device_id = $3 AND day = ANY($4::date[])
		ORDER BY day
		FOR UPDATE
	`, userID, source, deviceID, days)
	if err != nil {
		return nil, err
	}
	stored, err := pgx.CollectRows(rows, pgx.RowToAddrOfStructByPos[Report])
	if err != nil {
		return nil, err
	}
	byDay := make(map[time.Time]*Report, len(stored))
	for _, report := range stored {
		byDay[report.Day] = report
	}
	return byDay, nil
}

// DailySteps returns nil when nothing was synced for the day, which differs from zero steps.
func (r *PostgresRepo) DailySteps(ctx context.Context, userID string, day time.Time) (*DailySteps, error) {
	var total DailySteps
	err := r.db.QueryRow(ctx, `
		SELECT day, MAX(steps - COALESCE(manual_steps, 0)), MAX(received_at)
		FROM step_reports
		WHERE user_id = $1 AND day = $2
		GROUP BY day
	`, userID, day).Scan(&total.Day, &total.Steps, &total.SyncedAt)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	return &total, nil
}
