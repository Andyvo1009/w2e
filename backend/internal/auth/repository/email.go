package repository

import (
	"context"
	"errors"
	"time"

	"github.com/Andyvo1009/w2e/backend/internal/auth/service"
	"github.com/jackc/pgx/v5"
)

func (r *Postgres) SaveEmailCode(ctx context.Context, email, purpose string, hash []byte, ttl, cooldown time.Duration) error {
	tag, err := r.db.Exec(ctx, `
		INSERT INTO auth_email_codes (email, purpose, code_hash, expires_at, next_send_at, attempts_remaining)
		VALUES ($1, $2, $3, NOW() + make_interval(secs => $4), NOW() + make_interval(secs => $5), 5)
		ON CONFLICT (email) DO UPDATE SET
			purpose = EXCLUDED.purpose,
			code_hash = EXCLUDED.code_hash,
			expires_at = EXCLUDED.expires_at,
			next_send_at = EXCLUDED.next_send_at,
			attempts_remaining = EXCLUDED.attempts_remaining
		WHERE auth_email_codes.next_send_at <= NOW()
	`, email, purpose, hash, ttl.Seconds(), cooldown.Seconds())
	if err == nil && tag.RowsAffected() == 0 {
		return service.ErrEmailLimited
	}
	return err
}

func (r *Postgres) ConsumeEmailCode(ctx context.Context, email, purpose string, hash []byte) error {
	return consumeEmailCode(ctx, r.db, email, purpose, hash)
}

type rowQuerier interface {
	QueryRow(context.Context, string, ...any) pgx.Row
}

func consumeEmailCode(ctx context.Context, db rowQuerier, email, purpose string, hash []byte) error {
	var matched bool
	err := db.QueryRow(ctx, `
		UPDATE auth_email_codes
		SET attempts_remaining = CASE WHEN code_hash = $3 THEN 0 ELSE attempts_remaining - 1 END
		WHERE email = $1 AND purpose = $2 AND expires_at > NOW() AND attempts_remaining > 0
		RETURNING code_hash = $3
	`, email, purpose, hash).Scan(&matched)
	if errors.Is(err, pgx.ErrNoRows) || (err == nil && !matched) {
		return service.ErrInvalidCode
	}
	return err
}

// claimEmailCode expires an accepted code. It fails if the code was replaced or if account
// deletion removed it after it was accepted.
func claimEmailCode(ctx context.Context, tx pgx.Tx, email, purpose string, hash []byte) error {
	tag, err := tx.Exec(ctx, `
		UPDATE auth_email_codes SET expires_at = NOW()
		WHERE email = $1 AND purpose = $2 AND code_hash = $3 AND attempts_remaining = 0 AND expires_at > NOW()
	`, email, purpose, hash)
	if err == nil && tag.RowsAffected() == 0 {
		return service.ErrInvalidCode
	}
	return err
}
