package challenge

import (
	"context"
	"errors"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgxpool"
)

type PostgresRepo struct {
	db *pgxpool.Pool
}

func NewPostgresRepo(db *pgxpool.Pool) *PostgresRepo {
	return &PostgresRepo{db: db}
}

const selectChallenges = `
	SELECT c.id::text, c.title, c.first_day, c.last_day, c.target_steps, c.reward_points, c.active, c.stopped_at IS NOT NULL,
		(SELECT COUNT(*) FROM challenge_rewards r WHERE r.challenge_id = c.id)
	FROM challenges c
`

func scanChallenge(row pgx.CollectableRow) (Challenge, error) {
	var c Challenge
	err := row.Scan(&c.ID, &c.Title, &c.FirstDay, &c.LastDay, &c.TargetSteps, &c.Reward, &c.Active, &c.Stopped, &c.Rewarded)
	return c, err
}

func one(rows pgx.Rows, err error) (Challenge, error) {
	if err != nil {
		return Challenge{}, err
	}
	challenge, err := pgx.CollectExactlyOneRow(rows, scanChallenge)
	if errors.Is(err, pgx.ErrNoRows) {
		return Challenge{}, ErrNotFound
	}
	return challenge, err
}

func (r *PostgresRepo) list(ctx context.Context, offset, limit int) ([]Challenge, error) {
	rows, err := r.db.Query(ctx, selectChallenges+" ORDER BY c.first_day DESC, c.created_at DESC, c.id LIMIT $1 OFFSET $2", limit, offset)
	if err != nil {
		return nil, err
	}
	return pgx.CollectRows(rows, scanChallenge)
}

func (r *PostgresRepo) get(ctx context.Context, id string) (Challenge, error) {
	return one(r.db.Query(ctx, selectChallenges+" WHERE c.id = $1", id))
}

func (r *PostgresRepo) create(ctx context.Context, id string, d Details) error {
	_, err := r.db.Exec(ctx, `
		INSERT INTO challenges (id, title, first_day, last_day, target_steps, reward_points)
		VALUES ($1, $2, $3, $4, $5, $6)
		ON CONFLICT (id) DO NOTHING
	`, id, d.Title, d.FirstDay, d.LastDay, d.TargetSteps, d.Reward)
	return err
}

// change locks the challenge and saves what edit makes of it, so changes run one at a time.
func (r *PostgresRepo) change(ctx context.Context, id string, edit func(*Challenge) error) error {
	err := pgx.BeginFunc(ctx, r.db, func(tx pgx.Tx) error {
		c, err := one(tx.Query(ctx, selectChallenges+" WHERE c.id = $1 FOR NO KEY UPDATE OF c", id))
		if err != nil {
			return err
		}
		if err := edit(&c); err != nil {
			return err
		}
		_, err = tx.Exec(ctx, `
			UPDATE challenges SET title = $2, first_day = $3, last_day = $4, target_steps = $5, reward_points = $6,
				active = $7, stopped_at = CASE WHEN $8 THEN COALESCE(stopped_at, NOW()) END
			WHERE id = $1
		`, id, c.Title, c.FirstDay, c.LastDay, c.TargetSteps, c.Reward, c.Active, c.Stopped)
		return err
	})
	var pgErr *pgconn.PgError
	if errors.As(err, &pgErr) && pgErr.ConstraintName == "challenges_no_overlap" {
		return ErrOverlap
	}
	return err
}

// progress returns the challenge that covers today, else the next one, else the one that
// finished last, or nil when there is none. Steps are added up each time, so a late or
// corrected total needs no repair step.
func (r *PostgresRepo) progress(ctx context.Context, userID string, today time.Time) (*Progress, error) {
	var p Progress
	var rewarded bool
	err := r.db.QueryRow(ctx, `
		SELECT c.id::text, c.title, c.first_day, c.last_day, c.target_steps, c.reward_points, c.active,
			COALESCE((
				SELECT SUM(steps) FROM accepted_daily_steps
				WHERE user_id = $1 AND day BETWEEN c.first_day AND c.last_day
			), 0),
			EXISTS (SELECT 1 FROM challenge_rewards WHERE user_id = $1 AND challenge_id = c.id),
			EXISTS (SELECT 1 FROM points_ledger_entries WHERE user_id = $1 AND reason = 'challenge' AND reference = c.id::text)
		FROM challenges c
		WHERE c.active
		ORDER BY CASE WHEN c.first_day > $2::date THEN 1 WHEN c.last_day < $2::date THEN 2 ELSE 0 END,
			CASE WHEN c.first_day > $2::date THEN c.first_day END,
			c.last_day DESC
		LIMIT 1
	`, userID, today).Scan(&p.ID, &p.Title, &p.FirstDay, &p.LastDay, &p.TargetSteps, &p.Reward, &p.Active,
		&p.Steps, &rewarded, &p.Credited)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	p.Status = p.status(today)
	p.Reached = rewarded || p.Steps >= int64(p.TargetSteps)
	return &p, nil
}

// rewardTx records the rewards that the user's steps now reach in the challenges that
// cover one of the days, and returns the new ones. A concurrent sync that records the same
// reward waits here and then returns nothing.
func (r *PostgresRepo) rewardTx(ctx context.Context, tx pgx.Tx, userID string, days []time.Time) ([]Reward, error) {
	return rewards(tx.Query(ctx, `
		INSERT INTO challenge_rewards (user_id, challenge_id, steps, points)
		SELECT $1, c.id, walked.steps, c.reward_points
		FROM challenges c
		CROSS JOIN LATERAL (
			SELECT SUM(steps) AS steps FROM accepted_daily_steps
			WHERE user_id = $1 AND day BETWEEN c.first_day AND c.last_day
		) walked
		WHERE c.active AND c.reward_points IS NOT NULL AND walked.steps >= c.target_steps
			AND EXISTS (SELECT 1 FROM unnest($2::date[]) AS d(day) WHERE d.day BETWEEN c.first_day AND c.last_day)
		ORDER BY c.id
		ON CONFLICT (user_id, challenge_id) DO NOTHING
		RETURNING challenge_id::text, points
	`, userID, days))
}

func (r *PostgresRepo) rewardsTx(ctx context.Context, tx pgx.Tx, userID string) ([]Reward, error) {
	return rewards(tx.Query(ctx, "SELECT challenge_id::text, points FROM challenge_rewards WHERE user_id = $1 ORDER BY challenge_id", userID))
}

func rewards(rows pgx.Rows, err error) ([]Reward, error) {
	if err != nil {
		return nil, err
	}
	return pgx.CollectRows(rows, pgx.RowToStructByPos[Reward])
}

func (r *PostgresRepo) rewarded(ctx context.Context, userID string) (int64, error) {
	var points int64
	err := r.db.QueryRow(ctx, "SELECT COALESCE(SUM(points), 0) FROM challenge_rewards WHERE user_id = $1", userID).Scan(&points)
	return points, err
}
