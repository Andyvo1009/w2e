package activity

import (
	"context"
	"errors"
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

// SaveReports keeps each device's most recently read total, so replayed and late
// submissions cannot inflate a day. Devices are reconciled by their highest total
// because they can count the same steps.
//
// check returns the rules a report breaks, given the device's previous report for
// that day. Broken rules are recorded as flags in the same transaction. Rejected
// reports are not stored, and their days are left out of the result.
func (r *PostgresRepo) SaveReports(
	ctx context.Context,
	userID, source, deviceID string,
	reports []Report,
	check func(report Report, previous *Report) []Rule,
) ([]DailySteps, error) {
	tx, err := r.db.Begin(ctx)
	if err != nil {
		return nil, err
	}
	defer func() { _ = tx.Rollback(ctx) }()

	previous, err := lockReports(ctx, tx, userID, source, deviceID, reports)
	if err != nil {
		return nil, err
	}
	var days, observed, flagDays []time.Time
	var steps, flagSteps []int32
	var flagRules []string
	for _, report := range reports {
		rejected := false
		for _, rule := range check(report, previous[report.Day]) {
			rejected = rejected || rule.rejects()
			flagDays, flagRules, flagSteps = append(flagDays, report.Day), append(flagRules, string(rule)), append(flagSteps, report.Steps)
		}
		if !rejected {
			days, steps, observed = append(days, report.Day), append(steps, report.Steps), append(observed, report.ObservedAt)
		}
	}

	_, err = tx.Exec(ctx, `
		INSERT INTO step_reports (user_id, day, source, device_id, steps, observed_at)
		SELECT $1, d.day, $2, $3, d.steps, d.observed_at
		FROM unnest($4::date[], $5::integer[], $6::timestamptz[]) AS d(day, steps, observed_at)
		ORDER BY d.day
		ON CONFLICT (user_id, day, source, device_id) DO UPDATE
		SET steps = EXCLUDED.steps, observed_at = EXCLUDED.observed_at, received_at = NOW()
		WHERE step_reports.observed_at < EXCLUDED.observed_at
	`, userID, source, deviceID, days, steps, observed)
	if err != nil {
		return nil, err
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
			return nil, err
		}
	}

	rows, err := tx.Query(ctx, `
		SELECT day, MAX(steps), MAX(received_at)
		FROM step_reports
		WHERE user_id = $1 AND day = ANY($2::date[])
		GROUP BY day ORDER BY day
	`, userID, days)
	if err != nil {
		return nil, err
	}
	totals, err := pgx.CollectRows(rows, pgx.RowToStructByPos[DailySteps])
	if err != nil {
		return nil, err
	}
	return totals, tx.Commit(ctx)
}

// lockReports returns the device's stored reports for the submitted days and locks
// them, in the same day order as the later write, until tx ends.
func lockReports(ctx context.Context, tx pgx.Tx, userID, source, deviceID string, reports []Report) (map[time.Time]*Report, error) {
	days := make([]time.Time, len(reports))
	for i, report := range reports {
		days[i] = report.Day
	}
	rows, err := tx.Query(ctx, `
		SELECT day, steps, observed_at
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
		SELECT day, MAX(steps), MAX(received_at)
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
