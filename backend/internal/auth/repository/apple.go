package repository

import (
	"context"
	"time"

	"github.com/Andyvo1009/w2e/backend/internal/auth/service"
	"github.com/jackc/pgx/v5"
)

// ClaimAppleNonce succeeds once per nonce.
func (r *Postgres) ClaimAppleNonce(ctx context.Context, hash []byte, expiresAt time.Time) error {
	// Kept a little longer than the token, in case the clocks differ.
	if _, err := r.db.Exec(ctx, "DELETE FROM apple_used_nonces WHERE expires_at < NOW() - INTERVAL '1 hour'"); err != nil {
		return err
	}
	tag, err := r.db.Exec(ctx, `
		INSERT INTO apple_used_nonces (nonce_hash, expires_at) VALUES ($1, $2)
		ON CONFLICT (nonce_hash) DO NOTHING
	`, hash, expiresAt)
	if err == nil && tag.RowsAffected() == 0 {
		return service.ErrInvalidIdentity
	}
	return err
}

// SaveAppleToken replaces the encrypted token of the user's Apple identity. If the account was
// deleted in the meantime, the token is queued for revocation instead.
func (r *Postgres) SaveAppleToken(ctx context.Context, userID string, sealed []byte) error {
	// The lock waits for a deletion, which copies the token before it removes the user.
	tag, err := r.db.Exec(ctx, `
		WITH owner AS (SELECT id FROM users WHERE id = $1 FOR KEY SHARE)
		UPDATE auth_identities i SET apple_refresh_token = $2
		FROM owner WHERE i.user_id = owner.id AND i.provider = 'apple'
	`, userID, sealed)
	if err != nil || tag.RowsAffected() > 0 {
		return err
	}
	if _, err := r.db.Exec(ctx, "INSERT INTO apple_revocations (refresh_token) VALUES ($1)", sealed); err != nil {
		return err
	}
	return service.ErrInvalidIdentity
}

// PendingAppleRevocations marks and returns tokens that were not tried within retryAfter.
func (r *Postgres) PendingAppleRevocations(ctx context.Context, retryAfter time.Duration, limit int) ([]service.AppleRevocation, error) {
	rows, err := r.db.Query(ctx, `
		UPDATE apple_revocations SET attempted_at = NOW()
		WHERE id IN (
			SELECT id FROM apple_revocations
			WHERE attempted_at IS NULL OR attempted_at < NOW() - $1::interval
			ORDER BY attempted_at NULLS FIRST, created_at
			LIMIT $2
			FOR UPDATE SKIP LOCKED
		)
		RETURNING id::text, refresh_token
	`, retryAfter, limit)
	if err != nil {
		return nil, err
	}
	return pgx.CollectRows(rows, pgx.RowToStructByPos[service.AppleRevocation])
}

func (r *Postgres) FinishAppleRevocation(ctx context.Context, id string) error {
	_, err := r.db.Exec(ctx, "DELETE FROM apple_revocations WHERE id = $1", id)
	return err
}
