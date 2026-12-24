package wallet

import (
	"context"
	"errors"
	"fmt"
	"math"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

type PostgresRepo struct {
	db *pgxpool.Pool
}

func NewPostgresRepo(db *pgxpool.Pool) *PostgresRepo {
	return &PostgresRepo{db: db}
}

func (r *PostgresRepo) Begin(ctx context.Context) (pgx.Tx, error) {
	return r.db.Begin(ctx)
}

// Balance returns 0 for a user who has never had a ledger entry.
func (r *PostgresRepo) Balance(ctx context.Context, userID string) (int32, error) {
	var balance int32
	err := r.db.QueryRow(ctx, `
		SELECT COALESCE((SELECT balance FROM wallets WHERE user_id = $1), 0)
	`, userID).Scan(&balance)
	return balance, err
}

// Credited returns the user's total ledger amount for reason.
func (r *PostgresRepo) Credited(ctx context.Context, userID string, reason Reason) (int64, error) {
	var total int64
	err := r.db.QueryRow(ctx, `
		SELECT COALESCE(SUM(amount), 0) FROM points_ledger_entries WHERE user_id = $1 AND reason = $2
	`, userID, reason).Scan(&total)
	return total, err
}

// Transactions returns up to limit of the user's entries older than the entry
// with ID before, newest first. Posts for one user run one at a time, so a newer
// entry always has a higher ID.
func (r *PostgresRepo) Transactions(ctx context.Context, userID string, before int64, limit int) ([]Transaction, error) {
	rows, err := r.db.Query(ctx, `
		SELECT id, kind, amount, balance_after, reason, reference, created_at
		FROM points_ledger_entries
		WHERE user_id = $1 AND id < $2
		ORDER BY id DESC
		LIMIT $3
	`, userID, before, limit)
	if err != nil {
		return nil, err
	}
	return pgx.CollectRows(rows, pgx.RowToStructByPos[Transaction])
}

// lock creates the user's wallet if needed and locks it for the rest of tx.
// Every writer locks the wallet before reading or writing ledger entries, so
// posts for one user run one at a time.
func (r *PostgresRepo) lock(ctx context.Context, tx pgx.Tx, userID string) (int32, error) {
	if _, err := tx.Exec(ctx, `
		INSERT INTO wallets (user_id) VALUES ($1) ON CONFLICT (user_id) DO NOTHING
	`, userID); err != nil {
		return 0, err
	}
	var balance int32
	err := tx.QueryRow(ctx, "SELECT balance FROM wallets WHERE user_id = $1 FOR UPDATE", userID).Scan(&balance)
	return balance, err
}

// Post records entry and updates the balance inside tx.
func (r *PostgresRepo) Post(ctx context.Context, tx pgx.Tx, userID string, entry Entry) (Posted, error) {
	balance, err := r.lock(ctx, tx, userID)
	if err != nil {
		return Posted{}, err
	}
	return r.post(ctx, tx, userID, balance, entry)
}

// CreditUpTo credits whatever is missing for reason and reference to reach total.
// It returns false when earlier credits already cover total.
func (r *PostgresRepo) CreditUpTo(ctx context.Context, tx pgx.Tx, userID string, reason Reason, reference string, total int32) (Posted, bool, error) {
	balance, err := r.lock(ctx, tx, userID)
	if err != nil {
		return Posted{}, false, err
	}
	var credited int64
	if err := tx.QueryRow(ctx, `
		SELECT COALESCE(SUM(amount), 0) FROM points_ledger_entries
		WHERE user_id = $1 AND reason = $2 AND reference = $3
	`, userID, reason, reference).Scan(&credited); err != nil {
		return Posted{}, false, err
	}
	missing := int64(total) - credited
	if missing <= 0 {
		return Posted{}, false, nil
	}
	posted, err := r.post(ctx, tx, userID, balance, Entry{
		Kind:           KindCredit,
		Amount:         int32(missing),
		Reason:         reason,
		Reference:      reference,
		IdempotencyKey: fmt.Sprintf("%s:%s:%d", reason, reference, total),
	})
	return posted, err == nil, err
}

// post expects the wallet to be locked with the given balance.
func (r *PostgresRepo) post(ctx context.Context, tx pgx.Tx, userID string, balance int32, entry Entry) (Posted, error) {
	var existing Posted
	var kind Kind
	var reason Reason
	err := tx.QueryRow(ctx, `
		SELECT id, kind, amount, reason, balance_after, created_at
		FROM points_ledger_entries
		WHERE user_id = $1 AND idempotency_key = $2
	`, userID, entry.IdempotencyKey).Scan(&existing.ID, &kind, &existing.Amount, &reason, &existing.BalanceAfter, &existing.CreatedAt)
	if err == nil {
		if kind != entry.Kind || existing.Amount != entry.Amount || reason != entry.Reason {
			return Posted{}, ErrIdempotencyConflict
		}
		existing.Replayed = true
		return existing, nil
	}
	if !errors.Is(err, pgx.ErrNoRows) {
		return Posted{}, err
	}

	next := int64(balance) + int64(entry.Amount)
	if next < 0 {
		return Posted{}, ErrInsufficientBalance
	}
	if next > math.MaxInt32 {
		return Posted{}, fmt.Errorf("%w: balance would overflow", ErrInvalidEntry)
	}
	posted := Posted{Amount: entry.Amount, BalanceAfter: int32(next)}
	if err := tx.QueryRow(ctx, `
		INSERT INTO points_ledger_entries (user_id, kind, amount, balance_after, reason, reference, idempotency_key)
		VALUES ($1, $2, $3, $4, $5, $6, $7)
		RETURNING id, created_at
	`, userID, entry.Kind, entry.Amount, posted.BalanceAfter, entry.Reason, entry.Reference, entry.IdempotencyKey).Scan(&posted.ID, &posted.CreatedAt); err != nil {
		return Posted{}, err
	}
	if _, err := tx.Exec(ctx, `
		UPDATE wallets SET balance = $2, updated_at = clock_timestamp() WHERE user_id = $1
	`, userID, posted.BalanceAfter); err != nil {
		return Posted{}, err
	}
	return posted, nil
}
