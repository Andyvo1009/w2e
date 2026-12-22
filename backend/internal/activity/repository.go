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
func (r *PostgresRepo) SaveReports(ctx context.Context, userID, source, deviceID string, reports []Report) ([]DailySteps, error) {
	days := make([]time.Time, len(reports))
	steps := make([]int32, len(reports))
	observed := make([]time.Time, len(reports))
	for i, report := range reports {
		days[i], steps[i], observed[i] = report.Day, report.Steps, report.ObservedAt
	}

	tx, err := r.db.Begin(ctx)
	if err != nil {
		return nil, err
	}
	defer func() { _ = tx.Rollback(ctx) }()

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
