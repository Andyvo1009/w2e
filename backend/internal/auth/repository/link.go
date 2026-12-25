package repository

import (
	"context"
	"errors"
	"time"

	"github.com/Andyvo1009/w2e/backend/internal/auth/service"
	"github.com/jackc/pgx/v5"
)

func (r *Postgres) SignInMethods(ctx context.Context, userID string) ([]service.SignInMethod, error) {
	rows, err := r.db.Query(ctx, `
		SELECT provider, COALESCE(email, '') FROM auth_identities
		WHERE user_id = $1 ORDER BY created_at, provider
	`, userID)
	if err != nil {
		return nil, err
	}
	return pgx.CollectRows(rows, pgx.RowToStructByPos[service.SignInMethod])
}

func (r *Postgres) CheckRecentSignIn(ctx context.Context, session service.SessionRecord, window time.Duration) error {
	return checkRecentSignIn(ctx, r.db, session, window)
}

func checkRecentSignIn(ctx context.Context, db rowQuerier, session service.SessionRecord, window time.Duration) error {
	var recent bool
	err := db.QueryRow(ctx, `
		SELECT COALESCE(created_at > clock_timestamp() - make_interval(secs => $3), FALSE)
		FROM auth_sessions
		WHERE id = $1 AND user_id = $2 AND expires_at > clock_timestamp()
	`, session.ID, session.User.ID, window.Seconds()).Scan(&recent)
	if errors.Is(err, pgx.ErrNoRows) {
		return service.ErrInvalidSession
	}
	if err == nil && !recent {
		return service.ErrSignInTooOld
	}
	return err
}

// LinkIdentity adds an identity to the session's user. Repeating it changes nothing, except
// that an Apple token replaces the previous one.
func (r *Postgres) LinkIdentity(ctx context.Context, session service.SessionRecord, window time.Duration, identity service.Identity) error {
	tx, err := r.db.Begin(ctx)
	if err != nil {
		return err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	added, err := linkIdentity(ctx, tx, session, window, identity)
	if err != nil {
		return err
	}
	if !added && identity.AppleToken != nil {
		if _, err := tx.Exec(ctx, `
			UPDATE auth_identities SET apple_refresh_token = $2 WHERE user_id = $1 AND provider = 'apple'
		`, session.User.ID, identity.AppleToken); err != nil {
			return err
		}
	}
	return tx.Commit(ctx)
}

// LinkEmail uses the code, then adds the address and its password to the session's user.
// An address that the user already has keeps its password.
func (r *Postgres) LinkEmail(
	ctx context.Context, session service.SessionRecord, window time.Duration, email string, codeHash []byte, hashPassword func() (string, error),
) error {
	// Accepted, hashed and claimed in the same steps as SetEmailPassword.
	if err := consumeEmailCode(ctx, r.db, email, service.EmailLinkCode, codeHash); err != nil {
		return err
	}
	passwordHash, err := hashPassword()
	if err != nil {
		return err
	}
	tx, err := r.db.Begin(ctx)
	if err != nil {
		return err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	if err := claimEmailCode(ctx, tx, email, service.EmailLinkCode, codeHash); err != nil {
		return err
	}
	added, err := linkIdentity(ctx, tx, session, window, service.Identity{Provider: "email", Subject: email, Email: email})
	if err != nil {
		return err
	}
	if added {
		if _, err := tx.Exec(ctx, "UPDATE users SET password_hash = $2 WHERE id = $1", session.User.ID, passwordHash); err != nil {
			return err
		}
		if _, err := tx.Exec(ctx, "DELETE FROM auth_password_attempts WHERE email_hash = $1", service.PasswordAttemptKey(email)); err != nil {
			return err
		}
	}
	return tx.Commit(ctx)
}

// linkIdentity returns false when the user already has this identity. It leaves users.email
// alone, because operator access is granted by that address.
func linkIdentity(ctx context.Context, tx pgx.Tx, session service.SessionRecord, window time.Duration, identity service.Identity) (bool, error) {
	// Password reset and deletion lock the user before they end its sessions, so the session
	// is read after this lock.
	var userID string
	err := tx.QueryRow(ctx, "SELECT id::text FROM users WHERE id = $1 FOR UPDATE", session.User.ID).Scan(&userID)
	if errors.Is(err, pgx.ErrNoRows) {
		return false, service.ErrInvalidSession
	}
	if err != nil {
		return false, err
	}
	if err := checkRecentSignIn(ctx, tx, session, window); err != nil {
		return false, err
	}
	// Waits for a request that is adding the same identity. The unique constraints decide.
	tag, err := tx.Exec(ctx, `
		INSERT INTO auth_identities (id, user_id, provider, provider_user_id, email, apple_refresh_token)
		VALUES (gen_random_uuid(), $1, $2, $3, NULLIF($4, ''), $5)
		ON CONFLICT DO NOTHING
	`, userID, identity.Provider, identity.Subject, identity.Email, identity.AppleToken)
	if err != nil || tag.RowsAffected() > 0 {
		return err == nil, err
	}
	var owner string
	err = tx.QueryRow(ctx, `
		SELECT user_id::text FROM auth_identities WHERE provider = $1 AND provider_user_id = $2
	`, identity.Provider, identity.Subject).Scan(&owner)
	switch {
	case errors.Is(err, pgx.ErrNoRows):
		return false, service.ErrMethodInUse
	case err != nil:
		return false, err
	case owner != userID:
		return false, service.ErrIdentityTaken
	}
	return false, nil
}

// RevokeUnusedAppleToken queues the token unless an account uses the identity, because
// revoking it would also end that account's authorization.
func (r *Postgres) RevokeUnusedAppleToken(ctx context.Context, identity service.Identity) error {
	_, err := r.db.Exec(ctx, `
		INSERT INTO apple_revocations (refresh_token)
		SELECT $2 WHERE NOT EXISTS (
			SELECT 1 FROM auth_identities WHERE provider = 'apple' AND provider_user_id = $1
		)
	`, identity.Subject, identity.AppleToken)
	return err
}
