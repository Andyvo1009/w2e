package earning

import (
	"context"
	"errors"
	"fmt"
	"strings"
	"time"
	"unicode"
	"unicode/utf8"

	"github.com/Andyvo1009/w2e/backend/internal/wallet"
	"github.com/jackc/pgx/v5"
)

var (
	ErrUserNotFound = errors.New("user not found")
	ErrInvalidNote  = errors.New("a note of 1 to 500 characters is required")
)

const maxNoteLength = 500

// StatusChange is one entry in an account's earning audit trail.
type StatusChange struct {
	OperatorID string
	Suspended  bool
	Note       string
	CreatedAt  time.Time
}

// Status says whether an account's earning is suspended, how many points restoring it
// credits, how many wait for a decision on their day, and its audit trail, newest first.
type Status struct {
	Suspended   bool
	Held        int64
	UnderReview int64
	Changes     []StatusChange
}

// SetSuspended suspends or restores an account's earning and records who did it.
// While earning is suspended, step sync records awards but credits nothing.
// Restoring credits every held award in the same transaction, except on days that are
// on hold or rejected themselves. Asking for the state the account is already in
// changes nothing, so a retry is safe.
func (s *Service) SetSuspended(ctx context.Context, userID, operatorID string, suspended bool, note string) error {
	note, ok := cleanNote(note)
	if !ok {
		return ErrInvalidNote
	}
	return s.repo.setSuspended(ctx, userID, StatusChange{OperatorID: operatorID, Suspended: suspended, Note: note},
		func(ctx context.Context, tx pgx.Tx) error { return s.creditTx(ctx, tx, userID, nil) })
}

// Status returns the account's earning status with up to limit audit entries.
func (s *Service) Status(ctx context.Context, userID string, limit int) (Status, error) {
	status, err := s.repo.status(ctx, userID, limit)
	if err != nil {
		return Status{}, err
	}
	points, err := s.uncredited(ctx, userID)
	if err != nil {
		return Status{}, err
	}
	status.UnderReview = points.onHold
	if status.Suspended {
		status.Held = points.payable
	}
	return status, nil
}

// Hold returns what the account's owner may know about points that did not reach the
// wallet: that some wait, how many, and how many were recently not added. It never says why.
func (s *Service) Hold(ctx context.Context, userID string) (wallet.Hold, error) {
	points, err := s.uncredited(ctx, userID)
	if err != nil {
		return wallet.Hold{}, err
	}
	held := points.onHold
	if points.suspended {
		held += points.payable
	}
	return wallet.Hold{Active: points.suspended || held > 0, Points: held, Rejected: points.rejected}, nil
}

// uncreditedPoints are awarded points and challenge rewards that are not in the wallet.
type uncreditedPoints struct {
	suspended bool
	onHold    int64 // wait for a decision on a day
	payable   int64 // wait only for a suspended account
	rejected  int64 // rejected within holdPeriod
}

func (s *Service) uncredited(ctx context.Context, userID string) (uncreditedPoints, error) {
	since := time.Now().Add(-holdPeriod)
	points, err := s.repo.uncreditedAwards(ctx, userID, since)
	if err != nil {
		return uncreditedPoints{}, fmt.Errorf("read uncredited awards: %w", err)
	}
	rewards, err := s.challenges.Uncredited(ctx, userID, since)
	if err != nil {
		return uncreditedPoints{}, fmt.Errorf("read uncredited challenge rewards: %w", err)
	}
	points.onHold += rewards.OnHold
	points.payable += rewards.Payable
	points.rejected += rewards.Rejected
	return points, nil
}

// creditTx brings the credit of each of the days up to its award, or of every day when
// days is nil, and pays the challenge rewards that are due. Days on hold or rejected get
// nothing. The caller has locked the user and checked that earning is not suspended.
func (s *Service) creditTx(ctx context.Context, tx pgx.Tx, userID string, days []time.Time) error {
	awards, err := s.repo.payableAwardsTx(ctx, tx, userID, days)
	if err != nil {
		return fmt.Errorf("read payable awards: %w", err)
	}
	for _, award := range awards {
		day := award.Day.Format(time.DateOnly)
		if _, _, err := s.ledger.CreditUpToTx(ctx, tx, userID, wallet.ReasonDailyAward, day, award.Points); err != nil {
			return fmt.Errorf("credit points for %s: %w", day, err)
		}
	}
	rewards, err := s.challenges.PayableRewardsTx(ctx, tx, userID)
	if err != nil {
		return fmt.Errorf("read payable challenge rewards: %w", err)
	}
	for _, reward := range rewards {
		if _, _, err := s.ledger.CreditUpToTx(ctx, tx, userID, wallet.ReasonChallenge, reward.ChallengeID, reward.Points); err != nil {
			return fmt.Errorf("credit challenge %s: %w", reward.ChallengeID, err)
		}
	}
	return nil
}

// cleanNote trims an operator's note and reports whether it can be saved.
func cleanNote(note string) (string, bool) {
	note = strings.TrimSpace(note)
	return note, note != "" && utf8.RuneCountInString(note) <= maxNoteLength && !strings.ContainsFunc(note, isControlExceptNewline)
}

func isControlExceptNewline(r rune) bool {
	return unicode.IsControl(r) && r != '\n' && r != '\r' && r != '\t'
}

// suspendedTx reports whether the account's earning is suspended. The caller has locked
// the user, so a suspension or restore waits for the caller and the caller never credits
// points that a restore also credits or that a committed suspension holds.
func (r *PostgresRepo) suspendedTx(ctx context.Context, tx pgx.Tx, userID string) (bool, error) {
	var suspended bool
	err := tx.QueryRow(ctx, "SELECT suspended FROM earning_status WHERE user_id = $1", userID).Scan(&suspended)
	if errors.Is(err, pgx.ErrNoRows) {
		return false, nil
	}
	return suspended, err
}

func (r *PostgresRepo) setSuspended(ctx context.Context, userID string, change StatusChange, credit func(context.Context, pgx.Tx) error) error {
	tx, err := r.db.Begin(ctx)
	if err != nil {
		return err
	}
	defer func() { _ = tx.Rollback(ctx) }()

	if err := lockUser(ctx, tx, userID); err != nil {
		return err
	}
	previous, err := r.suspendedTx(ctx, tx, userID)
	if err != nil {
		return err
	}
	if previous == change.Suspended {
		return nil
	}

	if _, err := tx.Exec(ctx, `
		INSERT INTO earning_status (user_id, suspended) VALUES ($1, $2)
		ON CONFLICT (user_id) DO UPDATE SET suspended = EXCLUDED.suspended, updated_at = NOW()
	`, userID, change.Suspended); err != nil {
		return err
	}
	if _, err := tx.Exec(ctx, `
		INSERT INTO earning_status_changes (user_id, operator_id, suspended, note) VALUES ($1, $2, $3, $4)
	`, userID, change.OperatorID, change.Suspended, change.Note); err != nil {
		return err
	}
	if !change.Suspended {
		if err := credit(ctx, tx); err != nil {
			return err
		}
	}
	return tx.Commit(ctx)
}

// payableAwardsTx returns the awards that are not in the wallet yet and that nothing
// holds, on the given days or on every day when days is nil.
func (r *PostgresRepo) payableAwardsTx(ctx context.Context, tx pgx.Tx, userID string, days []time.Time) ([]Award, error) {
	rows, err := tx.Query(ctx, `
		SELECT a.day, a.eligible_steps, a.points, a.policy_version
		FROM daily_point_awards a
		JOIN uncredited_daily_awards u ON u.user_id = a.user_id AND u.day = a.day
		WHERE a.user_id = $1 AND ($2::date[] IS NULL OR a.day = ANY($2::date[]))
			AND NOT EXISTS (SELECT 1 FROM blocked_award_days b WHERE b.user_id = a.user_id AND b.day = a.day)
		ORDER BY a.day
	`, userID, days)
	if err != nil {
		return nil, err
	}
	return pgx.CollectRows(rows, pgx.RowToStructByPos[Award])
}

func (r *PostgresRepo) uncreditedAwards(ctx context.Context, userID string, rejectedSince time.Time) (uncreditedPoints, error) {
	var points uncreditedPoints
	err := r.db.QueryRow(ctx, `
		SELECT COALESCE((SELECT suspended FROM earning_status WHERE user_id = $1), FALSE),
			COALESCE(SUM(u.points) FILTER (WHERE NOT b.rejected), 0),
			COALESCE(SUM(u.points) FILTER (WHERE b.day IS NULL), 0),
			COALESCE(SUM(u.points) FILTER (WHERE b.rejected AND b.rejected_at > $2), 0)
		FROM uncredited_daily_awards u
		LEFT JOIN blocked_award_days b ON b.user_id = u.user_id AND b.day = u.day
		WHERE u.user_id = $1
	`, userID, rejectedSince).Scan(&points.suspended, &points.onHold, &points.payable, &points.rejected)
	return points, err
}

// status returns whether earning is suspended and the audit trail.
func (r *PostgresRepo) status(ctx context.Context, userID string, limit int) (Status, error) {
	var status Status
	var exists bool
	err := r.db.QueryRow(ctx, `
		SELECT EXISTS (SELECT 1 FROM users WHERE id = $1),
			COALESCE((SELECT suspended FROM earning_status WHERE user_id = $1), FALSE)
	`, userID).Scan(&exists, &status.Suspended)
	if err != nil {
		return Status{}, err
	}
	if !exists {
		return Status{}, ErrUserNotFound
	}
	rows, err := r.db.Query(ctx, `
		SELECT operator_id::text, suspended, note, created_at
		FROM earning_status_changes WHERE user_id = $1
		ORDER BY id DESC LIMIT $2
	`, userID, limit)
	if err != nil {
		return Status{}, err
	}
	status.Changes, err = pgx.CollectRows(rows, pgx.RowToStructByPos[StatusChange])
	return status, err
}
