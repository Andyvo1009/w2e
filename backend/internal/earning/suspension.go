package earning

import (
	"context"
	"errors"
	"fmt"
	"strings"
	"time"
	"unicode"
	"unicode/utf8"

	"github.com/Andyvo1009/w2e/backend/internal/challenge"
	"github.com/Andyvo1009/w2e/backend/internal/wallet"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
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

// Status says whether an account's earning is suspended, how many awarded points
// it has not been credited, and its audit trail, newest first.
type Status struct {
	Suspended bool
	Held      int64
	Changes   []StatusChange
}

// SetSuspended suspends or restores an account's earning and records who did it.
// While earning is suspended, step sync records awards but credits nothing.
// Restoring credits every held award in the same transaction. Asking for the
// state the account is already in changes nothing, so a retry is safe.
func (s *Service) SetSuspended(ctx context.Context, userID, operatorID string, suspended bool, note string) error {
	note = strings.TrimSpace(note)
	if note == "" || utf8.RuneCountInString(note) > maxNoteLength || strings.ContainsFunc(note, isControlExceptNewline) {
		return ErrInvalidNote
	}
	return s.repo.setSuspended(ctx, userID, StatusChange{OperatorID: operatorID, Suspended: suspended, Note: note},
		func(ctx context.Context, tx pgx.Tx, awards []Award) error {
			rewards, err := s.challenges.RewardsTx(ctx, tx, userID)
			if err != nil {
				return fmt.Errorf("read challenge rewards: %w", err)
			}
			return s.credit(ctx, tx, userID, awards, rewards)
		})
}

// Status returns the account's earning status with up to limit audit entries.
func (s *Service) Status(ctx context.Context, userID string, limit int) (Status, error) {
	status, awarded, err := s.repo.status(ctx, userID, limit)
	if err != nil {
		return Status{}, err
	}
	status.Held, err = s.held(ctx, userID, awarded)
	return status, err
}

// Hold returns what the account's owner may know about a suspension. Without one,
// nothing is held.
func (s *Service) Hold(ctx context.Context, userID string) (wallet.Hold, error) {
	suspended, awarded, err := s.repo.suspendedAwards(ctx, userID)
	if err != nil {
		return wallet.Hold{}, fmt.Errorf("read earning status: %w", err)
	}
	if !suspended {
		return wallet.Hold{}, nil
	}
	held, err := s.held(ctx, userID, awarded)
	if err != nil {
		return wallet.Hold{}, err
	}
	return wallet.Hold{Active: true, Points: held}, nil
}

// held returns the points of daily awards and challenge rewards that are not credited yet.
func (s *Service) held(ctx context.Context, userID string, awarded int64) (int64, error) {
	rewarded, err := s.challenges.Rewarded(ctx, userID)
	if err != nil {
		return 0, fmt.Errorf("read challenge rewards: %w", err)
	}
	held := awarded + rewarded
	for _, reason := range []wallet.Reason{wallet.ReasonDailyAward, wallet.ReasonChallenge} {
		credited, err := s.ledger.Credited(ctx, userID, reason)
		if err != nil {
			return 0, fmt.Errorf("read credited points: %w", err)
		}
		held -= credited
	}
	return max(held, 0), nil
}

// credit brings each award's and reward's credit up to its points.
func (s *Service) credit(ctx context.Context, tx pgx.Tx, userID string, awards []Award, rewards []challenge.Reward) error {
	for _, award := range awards {
		if award.Points == 0 {
			continue
		}
		day := award.Day.Format(time.DateOnly)
		if _, _, err := s.ledger.CreditUpToTx(ctx, tx, userID, wallet.ReasonDailyAward, day, award.Points); err != nil {
			return fmt.Errorf("credit points for %s: %w", day, err)
		}
	}
	for _, reward := range rewards {
		if _, _, err := s.ledger.CreditUpToTx(ctx, tx, userID, wallet.ReasonChallenge, reward.ChallengeID, reward.Points); err != nil {
			return fmt.Errorf("credit challenge %s: %w", reward.ChallengeID, err)
		}
	}
	return nil
}

func isControlExceptNewline(r rune) bool {
	return unicode.IsControl(r) && r != '\n' && r != '\r' && r != '\t'
}

// suspendedTx reports whether the account's earning is suspended. It holds a share
// lock on the status until the transaction ends, so a suspension or restore waits
// for the caller and the caller never credits points that a restore also credits
// or that a committed suspension holds.
func (r *PostgresRepo) suspendedTx(ctx context.Context, tx pgx.Tx, userID string) (bool, error) {
	var suspended bool
	err := tx.QueryRow(ctx, "SELECT suspended FROM earning_status WHERE user_id = $1 FOR SHARE", userID).Scan(&suspended)
	if errors.Is(err, pgx.ErrNoRows) {
		return false, nil
	}
	return suspended, err
}

func (r *PostgresRepo) setSuspended(ctx context.Context, userID string, change StatusChange, credit func(context.Context, pgx.Tx, []Award) error) error {
	tx, err := r.db.Begin(ctx)
	if err != nil {
		return err
	}
	defer func() { _ = tx.Rollback(ctx) }()

	// Create the status row if needed, then lock it, so changes and syncs for the
	// account run one at a time.
	_, err = tx.Exec(ctx, "INSERT INTO earning_status (user_id, suspended) VALUES ($1, FALSE) ON CONFLICT (user_id) DO NOTHING", userID)
	var pgErr *pgconn.PgError
	if errors.As(err, &pgErr) && pgErr.Code == "23503" {
		return ErrUserNotFound
	}
	if err != nil {
		return err
	}
	var previous bool
	if err := tx.QueryRow(ctx, "SELECT suspended FROM earning_status WHERE user_id = $1 FOR UPDATE", userID).Scan(&previous); err != nil {
		return err
	}
	if previous == change.Suspended {
		return tx.Commit(ctx)
	}

	if _, err := tx.Exec(ctx, "UPDATE earning_status SET suspended = $2, updated_at = NOW() WHERE user_id = $1", userID, change.Suspended); err != nil {
		return err
	}
	if _, err := tx.Exec(ctx, `
		INSERT INTO earning_status_changes (user_id, operator_id, suspended, note) VALUES ($1, $2, $3, $4)
	`, userID, change.OperatorID, change.Suspended, change.Note); err != nil {
		return err
	}
	if !change.Suspended {
		rows, err := tx.Query(ctx, `
			SELECT day, eligible_steps, points, policy_version
			FROM daily_point_awards WHERE user_id = $1 AND points > 0
			ORDER BY day
		`, userID)
		if err != nil {
			return err
		}
		awards, err := pgx.CollectRows(rows, pgx.RowToStructByPos[Award])
		if err != nil {
			return err
		}
		if err := credit(ctx, tx, awards); err != nil {
			return err
		}
	}
	return tx.Commit(ctx)
}

// suspendedAwards reports whether the account's earning is suspended and its total
// awarded points.
func (r *PostgresRepo) suspendedAwards(ctx context.Context, userID string) (suspended bool, awarded int64, err error) {
	err = r.db.QueryRow(ctx, `
		SELECT suspended, COALESCE((SELECT SUM(points) FROM daily_point_awards WHERE user_id = $1), 0)
		FROM earning_status WHERE user_id = $1
	`, userID).Scan(&suspended, &awarded)
	if errors.Is(err, pgx.ErrNoRows) {
		return false, 0, nil
	}
	return suspended, awarded, err
}

// status returns the account's status and audit trail, and its total awarded points.
func (r *PostgresRepo) status(ctx context.Context, userID string, limit int) (Status, int64, error) {
	var status Status
	var awarded int64
	var exists bool
	err := r.db.QueryRow(ctx, `
		SELECT EXISTS (SELECT 1 FROM users WHERE id = $1),
			COALESCE((SELECT suspended FROM earning_status WHERE user_id = $1), FALSE),
			COALESCE((SELECT SUM(points) FROM daily_point_awards WHERE user_id = $1), 0)
	`, userID).Scan(&exists, &status.Suspended, &awarded)
	if err != nil {
		return Status{}, 0, err
	}
	if !exists {
		return Status{}, 0, ErrUserNotFound
	}
	rows, err := r.db.Query(ctx, `
		SELECT operator_id::text, suspended, note, created_at
		FROM earning_status_changes WHERE user_id = $1
		ORDER BY id DESC LIMIT $2
	`, userID, limit)
	if err != nil {
		return Status{}, 0, err
	}
	status.Changes, err = pgx.CollectRows(rows, pgx.RowToStructByPos[StatusChange])
	return status, awarded, err
}
