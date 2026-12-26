package earning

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

// Policies returns every earning policy, newest effective day first.
func (r *PostgresRepo) Policies(ctx context.Context) ([]Policy, error) {
	rows, err := r.db.Query(ctx, `
		SELECT version, steps_per_point, daily_cap, effective_from
		FROM earning_policies
		ORDER BY effective_from DESC
	`)
	if err != nil {
		return nil, err
	}
	return pgx.CollectRows(rows, pgx.RowToStructByPos[Policy])
}

// awardColumns reads an award from daily_point_awards a. A rejected day shows only the
// points that reached the wallet.
const awardColumns = `
	a.day, a.eligible_steps,
	CASE WHEN EXISTS (SELECT 1 FROM blocked_award_days b WHERE b.user_id = a.user_id AND b.day = a.day AND b.rejected)
		THEN a.points - COALESCE((SELECT u.points FROM uncredited_daily_awards u WHERE u.user_id = a.user_id AND u.day = a.day), 0)
		ELSE a.points END,
	a.policy_version
`

// SaveAwards records each day's award, runs credit inside the same transaction and
// returns the stored awards by day. A day keeps its highest award: a replay, a
// concurrent sync or a lower revised total cannot reduce it. The user is locked first,
// then the wallet.
func (r *PostgresRepo) SaveAwards(
	ctx context.Context,
	userID string,
	awards []Award,
	credit func(ctx context.Context, tx pgx.Tx) error,
) ([]Award, error) {
	days := make([]time.Time, len(awards))
	versions := make([]int32, len(awards))
	steps := make([]int32, len(awards))
	points := make([]int32, len(awards))
	for i, award := range awards {
		days[i], versions[i], steps[i], points[i] = award.Day, award.PolicyVersion, award.EligibleSteps, award.Points
	}

	tx, err := r.db.Begin(ctx)
	if err != nil {
		return nil, err
	}
	defer func() { _ = tx.Rollback(ctx) }()

	if err := lockUser(ctx, tx, userID); err != nil {
		return nil, err
	}

	// Rows are written in day order so concurrent batches lock them consistently.
	_, err = tx.Exec(ctx, `
		INSERT INTO daily_point_awards AS current (user_id, day, policy_version, eligible_steps, points)
		SELECT $1, a.day, a.policy_version, a.eligible_steps, a.points
		FROM unnest($2::date[], $3::integer[], $4::integer[], $5::integer[])
			AS a(day, policy_version, eligible_steps, points)
		ORDER BY a.day
		ON CONFLICT (user_id, day) DO UPDATE
		SET policy_version = EXCLUDED.policy_version,
			eligible_steps = EXCLUDED.eligible_steps,
			points = EXCLUDED.points,
			updated_at = NOW()
		WHERE EXCLUDED.points > current.points
	`, userID, days, versions, steps, points)
	if err != nil {
		return nil, err
	}

	if err := credit(ctx, tx); err != nil {
		return nil, err
	}
	rows, err := tx.Query(ctx, "SELECT "+awardColumns+" FROM daily_point_awards a WHERE a.user_id = $1 AND a.day = ANY($2::date[]) ORDER BY a.day", userID, days)
	if err != nil {
		return nil, err
	}
	saved, err := pgx.CollectRows(rows, pgx.RowToStructByPos[Award])
	if err != nil {
		return nil, err
	}
	return saved, tx.Commit(ctx)
}

// DayAward returns nil when the day has no award.
func (r *PostgresRepo) DayAward(ctx context.Context, userID string, day time.Time) (*Award, error) {
	var award Award
	err := r.db.QueryRow(ctx, "SELECT "+awardColumns+" FROM daily_point_awards a WHERE a.user_id = $1 AND a.day = $2", userID, day).Scan(&award.Day, &award.EligibleSteps, &award.Points, &award.PolicyVersion)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	return &award, nil
}
