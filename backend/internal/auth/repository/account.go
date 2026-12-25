package repository

import (
	"context"
	"errors"

	"github.com/Andyvo1009/w2e/backend/internal/auth/service"
	"github.com/jackc/pgx/v5"
)

func (r *Postgres) HealthConsent(ctx context.Context, userID string) (service.HealthConsent, error) {
	var consent service.HealthConsent
	err := r.db.QueryRow(ctx, `
		SELECT COALESCE(c.status, 'not_set'), c.policy_version, c.updated_at
		FROM users u LEFT JOIN health_consents c ON c.user_id = u.id
		WHERE u.id = $1
	`, userID).Scan(&consent.Status, &consent.PolicyVersion, &consent.UpdatedAt)
	if errors.Is(err, pgx.ErrNoRows) {
		return service.HealthConsent{}, service.ErrInvalidSession
	}
	return consent, err
}

func (r *Postgres) UpdateHealthConsent(ctx context.Context, userID string, granted bool, version int) (service.HealthConsent, error) {
	var consent service.HealthConsent
	err := r.db.QueryRow(ctx, `
		INSERT INTO health_consents AS current (user_id, status, policy_version)
		SELECT id, CASE WHEN $2 THEN 'granted' ELSE 'denied' END, CASE WHEN $2 THEN $3::integer END
		FROM users WHERE id = $1 FOR KEY SHARE
		ON CONFLICT (user_id) DO UPDATE SET
			status = CASE
				WHEN $2 THEN 'granted'
				WHEN current.status = 'granted' THEN 'revoked'
				ELSE current.status
			END,
			policy_version = CASE WHEN $2 THEN EXCLUDED.policy_version ELSE current.policy_version END,
			updated_at = CASE
				WHEN ($2 AND (current.status <> 'granted' OR current.policy_version <> EXCLUDED.policy_version))
					OR (NOT $2 AND current.status = 'granted') THEN clock_timestamp()
				ELSE current.updated_at
			END
		RETURNING status, policy_version, updated_at
	`, userID, granted, version).Scan(&consent.Status, &consent.PolicyVersion, &consent.UpdatedAt)
	if errors.Is(err, pgx.ErrNoRows) {
		return service.HealthConsent{}, service.ErrInvalidSession
	}
	return consent, err
}

func (r *Postgres) DeleteAccount(ctx context.Context, userID, sessionID string) error {
	tx, err := r.db.Begin(ctx)
	if err != nil {
		return err
	}
	defer func() { _ = tx.Rollback(ctx) }()

	rows, err := tx.Query(ctx, `
		SELECT provider_user_id FROM auth_identities
		WHERE user_id = $1 AND provider = 'email'
		ORDER BY provider_user_id
	`, userID)
	if err != nil {
		return err
	}
	emails, err := pgx.CollectRows(rows, pgx.RowTo[string])
	if err != nil {
		return err
	}
	// Follow password reset's lock order: email code, user, then sessions.
	for _, email := range emails {
		if _, err := tx.Exec(ctx, "DELETE FROM auth_email_codes WHERE email = $1", email); err != nil {
			return err
		}
	}
	var lockedID string
	if err := tx.QueryRow(ctx, "SELECT id::text FROM users WHERE id = $1 FOR UPDATE", userID).Scan(&lockedID); err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return service.ErrInvalidSession
		}
		return err
	}
	if err := tx.QueryRow(ctx, `
		SELECT id::text FROM auth_sessions
		WHERE id = $1 AND user_id = $2 AND expires_at > clock_timestamp()
		FOR UPDATE
	`, sessionID, userID).Scan(&lockedID); err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return service.ErrInvalidSession
		}
		return err
	}
	// Deleting the user removes the identity, so its Apple token is queued for revocation first.
	if _, err := tx.Exec(ctx, `
		INSERT INTO apple_revocations (refresh_token)
		SELECT apple_refresh_token FROM auth_identities
		WHERE user_id = $1 AND apple_refresh_token IS NOT NULL
	`, userID); err != nil {
		return err
	}
	if _, err := tx.Exec(ctx, "DELETE FROM users WHERE id = $1", userID); err != nil {
		return err
	}
	for _, email := range emails {
		if _, err := tx.Exec(ctx, "DELETE FROM auth_password_attempts WHERE email_hash = $1", service.PasswordAttemptKey(email)); err != nil {
			return err
		}
	}
	return tx.Commit(ctx)
}

func (r *Postgres) UpdateProfile(ctx context.Context, userID, fullName string, dailyStepGoal *int32) (service.User, error) {
	var user service.User
	err := r.db.QueryRow(ctx, `
		UPDATE users SET full_name = NULLIF($2, ''), daily_step_goal = $3
		WHERE id = $1
		RETURNING id::text, COALESCE(email, ''), COALESCE(full_name, ''), daily_step_goal, onboarded_at
	`, userID, fullName, dailyStepGoal).Scan(&user.ID, &user.Email, &user.FullName, &user.DailyStepGoal, &user.OnboardedAt)
	if errors.Is(err, pgx.ErrNoRows) {
		return service.User{}, service.ErrInvalidSession
	}
	return user, err
}

// CompleteOnboarding keeps the first completion time when it is called again.
func (r *Postgres) CompleteOnboarding(ctx context.Context, userID string) (service.User, error) {
	var user service.User
	err := r.db.QueryRow(ctx, `
		UPDATE users SET onboarded_at = COALESCE(onboarded_at, NOW())
		WHERE id = $1
		RETURNING id::text, COALESCE(email, ''), COALESCE(full_name, ''), daily_step_goal, onboarded_at
	`, userID).Scan(&user.ID, &user.Email, &user.FullName, &user.DailyStepGoal, &user.OnboardedAt)
	if errors.Is(err, pgx.ErrNoRows) {
		return service.User{}, service.ErrInvalidSession
	}
	return user, err
}
