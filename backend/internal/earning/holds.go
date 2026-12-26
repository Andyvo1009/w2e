package earning

import (
	"context"
	"errors"
	"fmt"
	"log"
	"slices"
	"time"

	"github.com/jackc/pgx/v5"
)

// holdPeriod is how long a hold waits for an operator before its points are released.
// The app shows points that were not added for as long. Approved on 26 December 2026.
const holdPeriod = 7 * 24 * time.Hour

var (
	ErrHoldNotFound = errors.New("hold not found")
	// ErrHoldDecided means someone else decided first, and the first decision is final.
	ErrHoldDecided     = errors.New("hold already decided")
	ErrInvalidDecision = errors.New("a decision approves or rejects a hold")
)

// Suspicious reports whether the step flags raised on a day put its points on hold.
// Approved on 26 December 2026. A sudden jump alone can be a watch that synced late, so
// it needs a GPS rule about distance or speed beside it. GPS flags never hold on their own.
func Suspicious(rules []string) bool {
	for _, rule := range []string{"impossible_volume", "high_volume", "high_rate"} {
		if slices.Contains(rules, rule) {
			return true
		}
	}
	return slices.Contains(rules, "step_jump") &&
		(slices.Contains(rules, "gps_speed") || slices.Contains(rules, "gps_distance"))
}

// Decision is what happened to the points on hold.
type Decision string

const (
	DecisionApproved Decision = "approved" // the day earns normally
	DecisionRejected Decision = "rejected" // the day earns nothing more
)

// HoldDecision is the audit record of a decision. An empty OperatorID is an automatic
// release after holdPeriod.
type HoldDecision struct {
	Decision   Decision
	OperatorID string
	Note       string
	CreatedAt  time.Time
}

// DayHold is a day whose points wait, or waited, for an operator.
type DayHold struct {
	ID     int64
	UserID string
	Email  string
	Day    time.Time
	Steps  int32
	// Points are the day's points on hold, or that were on hold when it was decided.
	Points int32
	// RewardPoints are challenge rewards on hold that cover the day; 0 once decided.
	RewardPoints int64
	CreatedAt    time.Time
	ReleaseAt    time.Time
	Decision     *HoldDecision
}

// Holds returns up to limit holds after the hold with ID cursor, or from the start when it
// is 0. Open holds come oldest first, because those are released first, and decided ones
// newest first.
func (s *Service) Holds(ctx context.Context, decided bool, cursor int64, limit int) ([]DayHold, error) {
	return s.repo.holds(ctx, decided, cursor, limit)
}

// DecideHold records an operator's decision and, when it approves, credits the points in
// the same transaction. While the account is suspended they stay held until earning is
// restored. Sending the same decision again changes nothing, so a retry is safe.
func (s *Service) DecideHold(ctx context.Context, holdID int64, decision HoldDecision) error {
	if decision.Decision != DecisionApproved && decision.Decision != DecisionRejected {
		return ErrInvalidDecision
	}
	note, ok := cleanNote(decision.Note)
	if !ok || decision.OperatorID == "" {
		return ErrInvalidNote
	}
	decision.Note = note
	return s.decideHold(ctx, holdID, decision)
}

func (s *Service) decideHold(ctx context.Context, holdID int64, decision HoldDecision) error {
	return s.repo.decideHold(ctx, holdID, decision, func(ctx context.Context, tx pgx.Tx, userID string, day time.Time) error {
		suspended, err := s.repo.suspendedTx(ctx, tx, userID)
		if err != nil || suspended {
			return err
		}
		return s.creditTx(ctx, tx, userID, []time.Time{day})
	})
}

// ReleaseOverdue approves every hold that nobody decided in time and returns how many it
// released. Several API processes can run it at once.
func (s *Service) ReleaseOverdue(ctx context.Context) (int, error) {
	ids, err := s.repo.overdueHolds(ctx)
	if err != nil {
		return 0, err
	}
	released := 0
	var failed []error
	for _, id := range ids {
		switch err := s.decideHold(ctx, id, HoldDecision{Decision: DecisionApproved}); {
		case errors.Is(err, ErrHoldDecided), errors.Is(err, ErrHoldNotFound):
			// An operator was faster, or the account was deleted.
		case err != nil:
			failed = append(failed, fmt.Errorf("release hold %d: %w", id, err))
		default:
			released++
		}
	}
	return released, errors.Join(failed...)
}

// ReleaseEvery runs ReleaseOverdue now and then at each interval until ctx ends.
func (s *Service) ReleaseEvery(ctx context.Context, interval time.Duration) {
	ticker := time.NewTicker(interval)
	defer ticker.Stop()
	for {
		released, err := s.ReleaseOverdue(ctx)
		if err != nil && ctx.Err() == nil {
			log.Printf("release overdue holds: %v", err)
		}
		if released > 0 {
			log.Printf("released %d overdue holds", released)
		}
		select {
		case <-ctx.Done():
			return
		case <-ticker.C:
		}
	}
}

// lockUser makes everything that awards, holds or releases an account's points run one at
// a time, so none of them misses what another one writes. It also makes deleting the
// account wait.
func lockUser(ctx context.Context, tx pgx.Tx, userID string) error {
	err := tx.QueryRow(ctx, "SELECT id::text FROM users WHERE id = $1 FOR NO KEY UPDATE", userID).Scan(new(string))
	if errors.Is(err, pgx.ErrNoRows) {
		return ErrUserNotFound
	}
	return err
}

// holdSuspiciousDays puts days on hold that look suspicious and have points to hold: a
// synced day that is not fully credited, or a day that a challenge reward depends on. A
// day keeps its first hold and decision. Flags that an operator cleared do not count.
func (r *PostgresRepo) holdSuspiciousDays(ctx context.Context, tx pgx.Tx, userID string, synced []time.Time) error {
	rows, err := tx.Query(ctx, `
		SELECT f.day, array_agg(f.rule)
		FROM step_flags f
		LEFT JOIN LATERAL (
			SELECT decision FROM step_flag_reviews WHERE flag_id = f.id ORDER BY id DESC LIMIT 1
		) review ON TRUE
		WHERE f.user_id = $1 AND review.decision IS DISTINCT FROM 'cleared'
			AND NOT EXISTS (SELECT 1 FROM award_holds h WHERE h.user_id = f.user_id AND h.day = f.day)
		GROUP BY f.day
	`, userID)
	if err != nil {
		return err
	}
	var suspicious []time.Time
	var day time.Time
	var rules []string
	if _, err := pgx.ForEachRow(rows, []any{&day, &rules}, func() error {
		if Suspicious(rules) {
			suspicious = append(suspicious, day)
		}
		return nil
	}); err != nil {
		return err
	}
	if len(suspicious) == 0 {
		return nil
	}
	_, err = tx.Exec(ctx, `
		INSERT INTO award_holds (user_id, day, release_at)
		SELECT $1, d.day, NOW() + $4::interval
		FROM unnest($2::date[]) AS d(day)
		WHERE (d.day = ANY($3::date[])
				AND EXISTS (SELECT 1 FROM uncredited_daily_awards u WHERE u.user_id = $1 AND u.day = d.day))
			OR EXISTS (
				SELECT 1 FROM uncredited_challenge_rewards r
				WHERE r.user_id = $1 AND d.day BETWEEN r.first_day AND r.last_day
					AND r.target_steps > (
						SELECT COALESCE(SUM(s.steps), 0) FROM accepted_daily_steps s
						WHERE s.user_id = $1 AND s.day BETWEEN r.first_day AND r.last_day AND s.day <> ALL($2::date[])
							AND NOT EXISTS (SELECT 1 FROM blocked_award_days b WHERE b.user_id = $1 AND b.day = s.day)
					)
			)
		ORDER BY d.day
		ON CONFLICT (user_id, day) DO NOTHING
	`, userID, suspicious, synced, holdPeriod)
	return err
}

func (r *PostgresRepo) decideHold(ctx context.Context, holdID int64, decision HoldDecision, credit func(context.Context, pgx.Tx, string, time.Time) error) error {
	tx, err := r.db.Begin(ctx)
	if err != nil {
		return err
	}
	defer func() { _ = tx.Rollback(ctx) }()

	var userID string
	var day time.Time
	err = tx.QueryRow(ctx, "SELECT user_id::text, day FROM award_holds WHERE id = $1", holdID).Scan(&userID, &day)
	if errors.Is(err, pgx.ErrNoRows) {
		return ErrHoldNotFound
	}
	if err != nil {
		return err
	}
	if err := lockUser(ctx, tx, userID); errors.Is(err, ErrUserNotFound) {
		return ErrHoldNotFound
	} else if err != nil {
		return err
	}

	var first HoldDecision
	err = tx.QueryRow(ctx, `
		SELECT decision, COALESCE(operator_id::text, ''), note FROM award_hold_decisions WHERE hold_id = $1
	`, holdID).Scan(&first.Decision, &first.OperatorID, &first.Note)
	if err == nil {
		if first.Decision == decision.Decision && first.OperatorID == decision.OperatorID && first.Note == decision.Note {
			return nil
		}
		return ErrHoldDecided
	}
	if !errors.Is(err, pgx.ErrNoRows) {
		return err
	}
	if _, err := tx.Exec(ctx, `
		INSERT INTO award_hold_decisions (hold_id, decision, operator_id, note, points)
		VALUES ($1, $2, NULLIF($3, '')::uuid, $4,
			COALESCE((SELECT points FROM uncredited_daily_awards WHERE user_id = $5 AND day = $6), 0))
	`, holdID, decision.Decision, decision.OperatorID, decision.Note, userID, day); err != nil {
		return err
	}
	if decision.Decision == DecisionApproved {
		if err := credit(ctx, tx, userID, day); err != nil {
			return err
		}
	}
	return tx.Commit(ctx)
}

func (r *PostgresRepo) overdueHolds(ctx context.Context) ([]int64, error) {
	rows, err := r.db.Query(ctx, `
		SELECT h.id FROM award_holds h
		WHERE h.release_at <= NOW() AND NOT EXISTS (SELECT 1 FROM award_hold_decisions d WHERE d.hold_id = h.id)
		ORDER BY h.id
	`)
	if err != nil {
		return nil, err
	}
	return pgx.CollectRows(rows, pgx.RowTo[int64])
}

func (r *PostgresRepo) holds(ctx context.Context, decided bool, cursor int64, limit int) ([]DayHold, error) {
	rows, err := r.db.Query(ctx, `
		SELECT h.id, h.user_id::text, COALESCE(u.email, ''), h.day,
			COALESCE((SELECT s.steps FROM accepted_daily_steps s WHERE s.user_id = h.user_id AND s.day = h.day), 0),
			COALESCE(d.points, (SELECT a.points FROM uncredited_daily_awards a WHERE a.user_id = h.user_id AND a.day = h.day), 0),
			CASE WHEN d.hold_id IS NULL THEN COALESCE((
				SELECT SUM(r.points) FROM uncredited_challenge_rewards r
				WHERE r.user_id = h.user_id AND h.day BETWEEN r.first_day AND r.last_day AND r.on_hold
			), 0) ELSE 0 END,
			h.created_at, h.release_at, d.decision, d.operator_id::text, d.note, d.created_at
		FROM award_holds h
		JOIN users u ON u.id = h.user_id
		LEFT JOIN award_hold_decisions d ON d.hold_id = h.id
		WHERE (d.hold_id IS NOT NULL) = $1 AND ($2 = 0 OR CASE WHEN $1 THEN h.id < $2 ELSE h.id > $2 END)
		ORDER BY CASE WHEN $1 THEN -h.id ELSE h.id END
		LIMIT $3
	`, decided, cursor, limit)
	if err != nil {
		return nil, err
	}
	return pgx.CollectRows(rows, func(row pgx.CollectableRow) (DayHold, error) {
		var hold DayHold
		var decision *Decision
		var operatorID, note *string
		var decidedAt *time.Time
		err := row.Scan(&hold.ID, &hold.UserID, &hold.Email, &hold.Day, &hold.Steps, &hold.Points, &hold.RewardPoints,
			&hold.CreatedAt, &hold.ReleaseAt, &decision, &operatorID, &note, &decidedAt)
		if err == nil && decision != nil {
			hold.Decision = &HoldDecision{Decision: *decision, Note: *note, CreatedAt: *decidedAt}
			if operatorID != nil {
				hold.Decision.OperatorID = *operatorID
			}
		}
		return hold, err
	})
}
