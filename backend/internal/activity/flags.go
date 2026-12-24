package activity

import (
	"context"
	"errors"
	"time"

	"github.com/jackc/pgx/v5"
)

var (
	ErrFlagNotFound  = errors.New("step flag not found")
	ErrInvalidReview = errors.New("a review needs a known decision and a note of at most 500 characters")
)

// Decision is an operator's verdict on a flag.
type Decision string

const (
	DecisionCleared   Decision = "cleared"   // the steps look genuine
	DecisionConfirmed Decision = "confirmed" // the steps look fake
)

// Flag is a step total that broke an abuse rule, with its latest review if any.
type Flag struct {
	ID        int64
	UserID    string
	Day       time.Time
	Rule      Rule
	Steps     int32
	CreatedAt time.Time
	Review    *Review
}

// Review is one entry in a flag's audit trail.
type Review struct {
	OperatorID string
	Decision   Decision
	Note       string
	CreatedAt  time.Time
}

// Flags returns up to limit flags older than the flag with ID before, newest first.
func (r *PostgresRepo) Flags(ctx context.Context, reviewed bool, before int64, limit int) ([]Flag, error) {
	rows, err := r.db.Query(ctx, `
		SELECT f.id, f.user_id::text, f.day, f.rule, f.steps, f.created_at,
			v.operator_id::text, v.decision, v.note, v.created_at
		FROM step_flags f
		LEFT JOIN LATERAL (
			SELECT * FROM step_flag_reviews WHERE flag_id = f.id ORDER BY id DESC LIMIT 1
		) v ON TRUE
		WHERE f.id < $1 AND (v.id IS NOT NULL) = $2
		ORDER BY f.id DESC
		LIMIT $3
	`, before, reviewed, limit)
	if err != nil {
		return nil, err
	}
	return pgx.CollectRows(rows, scanFlag)
}

// scanFlag reads a flag followed by its latest review's columns, which are NULL
// when it has none.
func scanFlag(row pgx.CollectableRow) (Flag, error) {
	var flag Flag
	var operatorID, note *string
	var decision *Decision
	var reviewedAt *time.Time
	err := row.Scan(&flag.ID, &flag.UserID, &flag.Day, &flag.Rule, &flag.Steps, &flag.CreatedAt,
		&operatorID, &decision, &note, &reviewedAt)
	if err == nil && decision != nil {
		flag.Review = &Review{OperatorID: *operatorID, Decision: *decision, Note: *note, CreatedAt: *reviewedAt}
	}
	return flag, err
}

// UserFlags returns up to limit of the user's flags with their latest reviews,
// newest first.
func (r *PostgresRepo) UserFlags(ctx context.Context, userID string, limit int) ([]Flag, error) {
	rows, err := r.db.Query(ctx, `
		SELECT f.id, f.user_id::text, f.day, f.rule, f.steps, f.created_at,
			v.operator_id::text, v.decision, v.note, v.created_at
		FROM step_flags f
		LEFT JOIN LATERAL (
			SELECT * FROM step_flag_reviews WHERE flag_id = f.id ORDER BY id DESC LIMIT 1
		) v ON TRUE
		WHERE f.user_id = $1
		ORDER BY f.day DESC, f.id DESC
		LIMIT $2
	`, userID, limit)
	if err != nil {
		return nil, err
	}
	return pgx.CollectRows(rows, scanFlag)
}

// SaveReview adds a review to the flag's audit trail. Repeating the latest review
// returns it instead of adding another, so a retry is safe. A non-empty userID
// must own the flag, or the flag counts as not found.
func (r *PostgresRepo) SaveReview(ctx context.Context, flagID int64, userID string, review Review) (Review, error) {
	tx, err := r.db.Begin(ctx)
	if err != nil {
		return Review{}, err
	}
	defer func() { _ = tx.Rollback(ctx) }()

	// The lock makes reviews of one flag run one at a time.
	err = tx.QueryRow(ctx, "SELECT id FROM step_flags WHERE id = $1 AND ($2 = '' OR user_id::text = $2) FOR UPDATE", flagID, userID).Scan(new(int64))
	if errors.Is(err, pgx.ErrNoRows) {
		return Review{}, ErrFlagNotFound
	}
	if err != nil {
		return Review{}, err
	}
	var latest Review
	err = tx.QueryRow(ctx, `
		SELECT operator_id::text, decision, note, created_at
		FROM step_flag_reviews WHERE flag_id = $1 ORDER BY id DESC LIMIT 1
	`, flagID).Scan(&latest.OperatorID, &latest.Decision, &latest.Note, &latest.CreatedAt)
	if err != nil && !errors.Is(err, pgx.ErrNoRows) {
		return Review{}, err
	}
	if err == nil && latest.OperatorID == review.OperatorID && latest.Decision == review.Decision && latest.Note == review.Note {
		return latest, nil
	}
	err = tx.QueryRow(ctx, `
		INSERT INTO step_flag_reviews (flag_id, operator_id, decision, note)
		VALUES ($1, $2, $3, $4) RETURNING created_at
	`, flagID, review.OperatorID, review.Decision, review.Note).Scan(&review.CreatedAt)
	if err != nil {
		return Review{}, err
	}
	return review, tx.Commit(ctx)
}
