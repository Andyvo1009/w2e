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

// SaveReports saves each day that this device has not already synced for another
// account. It returns the totals of all the reported days and the days it left out.
//
// It keeps each device's most recently read total, so replayed and late
// submissions cannot inflate a day. Devices are reconciled by their highest total
// because they can count the same steps. Steps typed in by hand are not counted.
func (r *PostgresRepo) SaveReports(ctx context.Context, userID, source, deviceID string, reports []Report) ([]DailySteps, []Rejection, error) {
	days := make([]time.Time, len(reports))
	steps := make([]int32, len(reports))
	manual := make([]*int32, len(reports))
	observed := make([]time.Time, len(reports))
	for i, report := range reports {
		days[i], steps[i], manual[i], observed[i] = report.Day, report.Steps, report.ManualSteps, report.ObservedAt
	}

	tx, err := r.db.Begin(ctx)
	if err != nil {
		return nil, nil, err
	}
	defer func() { _ = tx.Rollback(ctx) }()

	// A concurrent claim for the same day waits here until the first one commits.
	_, err = tx.Exec(ctx, `
		INSERT INTO step_day_claims (device_id, day, user_id)
		SELECT $1, d.day, $2 FROM unnest($3::date[]) AS d(day)
		ORDER BY d.day
		ON CONFLICT (device_id, day) DO NOTHING
	`, deviceID, userID, days)
	if err != nil {
		return nil, nil, err
	}
	_, err = tx.Exec(ctx, `
		INSERT INTO step_reports (user_id, day, source, device_id, steps, manual_steps, observed_at)
		SELECT $1, d.day, $2, $3, d.steps, d.manual_steps, d.observed_at
		FROM unnest($4::date[], $5::integer[], $6::integer[], $7::timestamptz[]) AS d(day, steps, manual_steps, observed_at)
		JOIN step_day_claims c ON c.device_id = $3 AND c.day = d.day AND c.user_id = $1
		ORDER BY d.day
		ON CONFLICT (user_id, day, source, device_id) DO UPDATE
		SET steps = EXCLUDED.steps, manual_steps = EXCLUDED.manual_steps,
			observed_at = EXCLUDED.observed_at, received_at = NOW()
		WHERE step_reports.observed_at < EXCLUDED.observed_at
	`, userID, source, deviceID, days, steps, manual, observed)
	if err != nil {
		return nil, nil, err
	}

	rows, err := tx.Query(ctx, `
		SELECT d.day FROM unnest($3::date[]) AS d(day)
		WHERE NOT EXISTS (
			SELECT 1 FROM step_day_claims c
			WHERE c.device_id = $2 AND c.day = d.day AND c.user_id = $1
		)
		ORDER BY d.day
	`, userID, deviceID, days)
	if err != nil {
		return nil, nil, err
	}
	rejected, err := pgx.CollectRows(rows, func(row pgx.CollectableRow) (Rejection, error) {
		rejection := Rejection{Reason: ReasonOtherAccount}
		return rejection, row.Scan(&rejection.Day)
	})
	if err != nil {
		return nil, nil, err
	}

	rows, err = tx.Query(ctx, `
		SELECT day, MAX(steps - COALESCE(manual_steps, 0)), MAX(received_at)
		FROM step_reports
		WHERE user_id = $1 AND day = ANY($2::date[])
		GROUP BY day ORDER BY day
	`, userID, days)
	if err != nil {
		return nil, nil, err
	}
	totals, err := pgx.CollectRows(rows, pgx.RowToStructByPos[DailySteps])
	if err != nil {
		return nil, nil, err
	}
	return totals, rejected, tx.Commit(ctx)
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
