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
	Steps     int32 // the day's steps when the flag was raised
	CreatedAt time.Time
	Review    *Review
	// For a GPS rule: the recording behind it, nil for gps_distance or once the
	// user deleted it, and what the rule measured.
	RecordingID *string
	Measured    *float64
}

// GPSFlag is a GPS rule broken on a user's day.
type GPSFlag struct {
	UserID      string
	Day         time.Time // calendar day in Asia/Ho_Chi_Minh, as midnight UTC
	Rule        Rule
	RecordingID *string
	Measured    float64
}

// AddGPSFlags records the flags with the day's steps. A rule already flagged for
// the user and day is left as it is, so checking again is safe.
func (r *PostgresRepo) AddGPSFlags(ctx context.Context, flags []GPSFlag) error {
	users, days, rules := make([]string, len(flags)), make([]time.Time, len(flags)), make([]string, len(flags))
	recordings, measured := make([]*string, len(flags)), make([]float64, len(flags))
	for i, f := range flags {
		users[i], days[i], rules[i], recordings[i], measured[i] = f.UserID, f.Day, string(f.Rule), f.RecordingID, f.Measured
	}
	// The recording or the account may have been deleted since it was checked.
	_, err := r.db.Exec(ctx, `
		INSERT INTO step_flags (user_id, day, rule, steps, recording_id, measured)
		SELECT f.user_id, f.day, f.rule,
			COALESCE((SELECT MAX(s.steps - COALESCE(s.manual_steps, 0)) FROM step_reports s
				WHERE s.user_id = f.user_id AND s.day = f.day), 0),
			f.recording_id, f.measured
		FROM unnest($1::uuid[], $2::date[], $3::text[], $4::uuid[], $5::float8[])
			AS f(user_id, day, rule, recording_id, measured)
		WHERE EXISTS (SELECT 1 FROM users WHERE id = f.user_id)
			AND (f.recording_id IS NULL OR EXISTS (SELECT 1 FROM recordings WHERE id = f.recording_id))
		ON CONFLICT (user_id, day, rule) DO NOTHING
	`, users, days, rules, recordings, measured)
	return err
}

// UserDay names one user's calendar day, as midnight UTC.
type UserDay struct {
	UserID string
	Day    time.Time
}

// StepTotals returns the eligible step total of each day that has one.
func (r *PostgresRepo) StepTotals(ctx context.Context, days []UserDay) (map[UserDay]DailySteps, error) {
	users, dates := make([]string, len(days)), make([]time.Time, len(days))
	for i, d := range days {
		users[i], dates[i] = d.UserID, d.Day
	}
	rows, err := r.db.Query(ctx, `
		SELECT s.user_id::text, s.day, MAX(s.steps - COALESCE(s.manual_steps, 0)), MAX(s.received_at)
		FROM step_reports s
		JOIN unnest($1::uuid[], $2::date[]) AS d(user_id, day) ON s.user_id = d.user_id AND s.day = d.day
		GROUP BY s.user_id, s.day
	`, users, dates)
	if err != nil {
		return nil, err
	}
	totals := make(map[UserDay]DailySteps)
	var userID string
	var total DailySteps
	_, err = pgx.ForEachRow(rows, []any{&userID, &total.Day, &total.Steps, &total.SyncedAt}, func() error {
		totals[UserDay{userID, dateOnly(total.Day)}] = total
		return nil
	})
	return totals, err
}

// dateOnly is the calendar day of t as midnight UTC.
func dateOnly(t time.Time) time.Time {
	year, month, day := t.Date()
	return time.Date(year, month, day, 0, 0, 0, 0, time.UTC)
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
			f.recording_id::text, f.measured, v.operator_id::text, v.decision, v.note, v.created_at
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

// scanFlag reads a flag and its GPS columns, followed by its latest review's columns, which are NULL
// when it has none.
func scanFlag(row pgx.CollectableRow) (Flag, error) {
	var flag Flag
	var operatorID, note *string
	var decision *Decision
	var reviewedAt *time.Time
	err := row.Scan(&flag.ID, &flag.UserID, &flag.Day, &flag.Rule, &flag.Steps, &flag.CreatedAt,
		&flag.RecordingID, &flag.Measured, &operatorID, &decision, &note, &reviewedAt)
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
			f.recording_id::text, f.measured, v.operator_id::text, v.decision, v.note, v.created_at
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

// DayFlags returns every flag on the days with its latest review, oldest first.
func (r *PostgresRepo) DayFlags(ctx context.Context, days []UserDay) (map[UserDay][]Flag, error) {
	users, dates := make([]string, len(days)), make([]time.Time, len(days))
	for i, d := range days {
		users[i], dates[i] = d.UserID, d.Day
	}
	rows, err := r.db.Query(ctx, `
		SELECT f.id, f.user_id::text, f.day, f.rule, f.steps, f.created_at,
			f.recording_id::text, f.measured, v.operator_id::text, v.decision, v.note, v.created_at
		FROM step_flags f
		JOIN unnest($1::uuid[], $2::date[]) AS d(user_id, day) ON f.user_id = d.user_id AND f.day = d.day
		LEFT JOIN LATERAL (
			SELECT * FROM step_flag_reviews WHERE flag_id = f.id ORDER BY id DESC LIMIT 1
		) v ON TRUE
		ORDER BY f.id
	`, users, dates)
	if err != nil {
		return nil, err
	}
	flags, err := pgx.CollectRows(rows, scanFlag)
	if err != nil {
		return nil, err
	}
	byDay := make(map[UserDay][]Flag)
	for _, flag := range flags {
		key := UserDay{flag.UserID, dateOnly(flag.Day)}
		byDay[key] = append(byDay[key], flag)
	}
	return byDay, nil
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
