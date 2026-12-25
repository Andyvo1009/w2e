package repository

import (
	"context"
	"errors"
	"time"

	"github.com/Andyvo1009/w2e/backend/internal/auth/service"
	"github.com/jackc/pgx/v5"
)

func (r *Postgres) EmailPassword(ctx context.Context, email string) (service.User, *string, error) {
	var user service.User
	var hash *string
	err := r.db.QueryRow(ctx, `
		SELECT u.id::text, COALESCE(u.email, ''), COALESCE(u.full_name, ''), u.daily_step_goal, u.onboarded_at, u.password_hash
		FROM auth_identities ai JOIN users u ON u.id = ai.user_id
		WHERE ai.provider = 'email' AND ai.provider_user_id = $1
	`, email).Scan(&user.ID, &user.Email, &user.FullName, &user.DailyStepGoal, &user.OnboardedAt, &hash)
	if errors.Is(err, pgx.ErrNoRows) {
		return service.User{}, nil, nil
	}
	return user, hash, err
}

func (r *Postgres) RecordPasswordAttempt(ctx context.Context, emailHash []byte) error {
	if _, err := r.db.Exec(ctx, "DELETE FROM auth_password_attempts WHERE reset_at <= NOW()"); err != nil {
		return err
	}
	tag, err := r.db.Exec(ctx, `
		INSERT INTO auth_password_attempts (email_hash, attempts, reset_at)
		VALUES ($1, 1, NOW() + INTERVAL '15 minutes')
		ON CONFLICT (email_hash) DO UPDATE SET
			attempts = CASE WHEN auth_password_attempts.reset_at <= NOW() THEN 1 ELSE auth_password_attempts.attempts + 1 END,
			reset_at = CASE WHEN auth_password_attempts.reset_at <= NOW() THEN EXCLUDED.reset_at ELSE auth_password_attempts.reset_at END
		WHERE auth_password_attempts.reset_at <= NOW() OR auth_password_attempts.attempts < 10
	`, emailHash)
	if err == nil && tag.RowsAffected() == 0 {
		return service.ErrPasswordLimited
	}
	return err
}

func (r *Postgres) CreateEmailSession(
	ctx context.Context, userID string, expectedHash *string, attemptKey, refreshHash []byte, expiresAt time.Time,
) (string, error) {
	var id string
	// Lock the same row as password reset. Sign-in can only issue a session for the
	// exact credential it verified, including NULL for legacy email-code clients.
	// A successful sign-in clears the address's attempt count in the same statement.
	err := r.db.QueryRow(ctx, `
		WITH authorized AS (
			SELECT id FROM users WHERE id = $1 AND password_hash IS NOT DISTINCT FROM $2::text FOR UPDATE
		), cleared AS (
			DELETE FROM auth_password_attempts
			WHERE email_hash = $3 AND EXISTS (SELECT 1 FROM authorized)
		)
		INSERT INTO auth_sessions (id, user_id, refresh_hash, expires_at)
		SELECT gen_random_uuid(), id, $4, $5 FROM authorized
		RETURNING id::text
	`, userID, expectedHash, attemptKey, refreshHash, expiresAt).Scan(&id)
	if errors.Is(err, pgx.ErrNoRows) {
		return "", service.ErrInvalidCredentials
	}
	return id, err
}

func (r *Postgres) SetEmailPassword(ctx context.Context, email string, codeHash []byte, hashPassword func() (string, error)) error {
	// Accept the code in its own statement, so failed guesses stay counted.
	if err := consumeEmailCode(ctx, r.db, email, service.EmailPasswordCode, codeHash); err != nil {
		return err
	}

	// Hash only after the code is accepted, so an invalid code cannot trigger
	// password work, and outside the transaction, so no row lock is held while hashing.
	passwordHash, err := hashPassword()
	if err != nil {
		return err
	}

	tx, err := r.db.Begin(ctx)
	if err != nil {
		return err
	}
	defer func() { _ = tx.Rollback(ctx) }()

	// Claim the accepted code by expiring it. The claim fails if the code was
	// replaced or if account deletion removed it after it was accepted.
	tag, err := tx.Exec(ctx, `
		UPDATE auth_email_codes SET expires_at = NOW()
		WHERE email = $1 AND purpose = $2 AND code_hash = $3 AND attempts_remaining = 0 AND expires_at > NOW()
	`, email, service.EmailPasswordCode, codeHash)
	if err != nil {
		return err
	}
	if tag.RowsAffected() == 0 {
		return service.ErrInvalidCode
	}

	var id string
	err = tx.QueryRow(ctx, `
		UPDATE users u SET password_hash = $2
		FROM auth_identities ai
		WHERE ai.provider = 'email' AND ai.provider_user_id = $1 AND u.id = ai.user_id
		RETURNING u.id::text
	`, email, passwordHash).Scan(&id)
	if errors.Is(err, pgx.ErrNoRows) {
		err = tx.QueryRow(ctx, `
			WITH new_user AS (
				INSERT INTO users (id, email, password_hash) VALUES (gen_random_uuid(), $1, $2)
				RETURNING id
			)
			INSERT INTO auth_identities (id, user_id, provider, provider_user_id, email)
			SELECT gen_random_uuid(), id, 'email', $1, $1 FROM new_user
			RETURNING user_id::text
		`, email, passwordHash).Scan(&id)
	}
	if err != nil {
		return err
	}
	if _, err := tx.Exec(ctx, "DELETE FROM auth_sessions WHERE user_id = $1", id); err != nil {
		return err
	}
	if _, err := tx.Exec(ctx, "DELETE FROM auth_password_attempts WHERE email_hash = $1", service.PasswordAttemptKey(email)); err != nil {
		return err
	}
	return tx.Commit(ctx)
}
