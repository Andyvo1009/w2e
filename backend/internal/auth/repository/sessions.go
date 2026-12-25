package repository

import (
	"context"
	"errors"
	"time"

	"github.com/Andyvo1009/w2e/backend/internal/auth/service"
	"github.com/jackc/pgx/v5"
)

func (r *Postgres) FindOrCreateByIdentity(ctx context.Context, provider, providerUserID, email, fullName string) (service.User, error) {
	user, err := r.findIdentity(ctx, provider, providerUserID)
	if !errors.Is(err, pgx.ErrNoRows) {
		return user, err
	}

	tx, err := r.db.Begin(ctx)
	if err != nil {
		return service.User{}, err
	}
	defer func() { _ = tx.Rollback(ctx) }()

	err = tx.QueryRow(ctx, `
		INSERT INTO users (id, email, full_name)
		VALUES (gen_random_uuid(), NULLIF($1, ''), NULLIF($2, ''))
		RETURNING id::text, COALESCE(email, ''), COALESCE(full_name, ''), daily_step_goal, onboarded_at
	`, email, fullName).Scan(&user.ID, &user.Email, &user.FullName, &user.DailyStepGoal, &user.OnboardedAt)
	if err != nil {
		return service.User{}, err
	}

	tag, err := tx.Exec(ctx, `
		INSERT INTO auth_identities (id, user_id, provider, provider_user_id, email)
		VALUES (gen_random_uuid(), $1, $2, $3, NULLIF($4, ''))
		ON CONFLICT (provider, provider_user_id) DO NOTHING
	`, user.ID, provider, providerUserID, email)
	if err != nil {
		return service.User{}, err
	}
	if tag.RowsAffected() == 0 {
		if err := tx.Rollback(ctx); err != nil {
			return service.User{}, err
		}
		return r.findIdentity(ctx, provider, providerUserID)
	}
	if err := tx.Commit(ctx); err != nil {
		return service.User{}, err
	}
	return user, nil
}

func (r *Postgres) findIdentity(ctx context.Context, provider, providerUserID string) (service.User, error) {
	var user service.User
	err := r.db.QueryRow(ctx, `
		SELECT u.id::text, COALESCE(u.email, ''), COALESCE(u.full_name, ''), u.daily_step_goal, u.onboarded_at
		FROM auth_identities ai
		JOIN users u ON u.id = ai.user_id
		WHERE ai.provider = $1 AND ai.provider_user_id = $2
	`, provider, providerUserID).Scan(&user.ID, &user.Email, &user.FullName, &user.DailyStepGoal, &user.OnboardedAt)
	return user, err
}

func (r *Postgres) CreateSession(ctx context.Context, userID string, hash []byte, expiresAt time.Time) (string, error) {
	var id string
	err := r.db.QueryRow(ctx, `
		INSERT INTO auth_sessions (id, user_id, refresh_hash, expires_at)
		VALUES (gen_random_uuid(), $1, $2, $3) RETURNING id::text
	`, userID, hash, expiresAt).Scan(&id)
	return id, err
}

func (r *Postgres) RotateSession(ctx context.Context, previous, next []byte) (service.SessionRecord, error) {
	var session service.SessionRecord
	err := r.db.QueryRow(ctx, `
		UPDATE auth_sessions s SET refresh_hash = $2
		FROM users u
		WHERE s.refresh_hash = $1 AND s.expires_at > NOW() AND u.id = s.user_id
		RETURNING s.id::text, u.id::text, COALESCE(u.email, ''), COALESCE(u.full_name, ''), u.daily_step_goal, u.onboarded_at
	`, previous, next).Scan(&session.ID, &session.User.ID, &session.User.Email, &session.User.FullName, &session.User.DailyStepGoal, &session.User.OnboardedAt)
	if errors.Is(err, pgx.ErrNoRows) {
		return service.SessionRecord{}, service.ErrInvalidSession
	}
	return session, err
}

func (r *Postgres) SessionUser(ctx context.Context, sessionID, userID string) (service.User, service.Role, error) {
	var user service.User
	var role service.Role
	err := r.db.QueryRow(ctx, `
		SELECT u.id::text, COALESCE(u.email, ''), COALESCE(u.full_name, ''), u.daily_step_goal, u.onboarded_at, u.role
		FROM auth_sessions s JOIN users u ON u.id = s.user_id
		WHERE s.id = $1 AND u.id = $2 AND s.expires_at > NOW()
	`, sessionID, userID).Scan(&user.ID, &user.Email, &user.FullName, &user.DailyStepGoal, &user.OnboardedAt, &role)
	if errors.Is(err, pgx.ErrNoRows) {
		return service.User{}, "", service.ErrInvalidSession
	}
	return user, role, err
}

func (r *Postgres) RevokeSession(ctx context.Context, hash []byte) error {
	_, err := r.db.Exec(ctx, `DELETE FROM auth_sessions WHERE refresh_hash = $1`, hash)
	return err
}

// SessionByHash reads a session and its user's current role without rotating it.
func (r *Postgres) SessionByHash(ctx context.Context, hash []byte) (service.SessionRecord, error) {
	var session service.SessionRecord
	err := r.db.QueryRow(ctx, `
		SELECT s.id::text, u.id::text, COALESCE(u.email, ''), COALESCE(u.full_name, ''), u.daily_step_goal, u.onboarded_at, u.role
		FROM auth_sessions s JOIN users u ON u.id = s.user_id
		WHERE s.refresh_hash = $1 AND s.expires_at > NOW()
	`, hash).Scan(&session.ID, &session.User.ID, &session.User.Email, &session.User.FullName, &session.User.DailyStepGoal, &session.User.OnboardedAt, &session.Role)
	if errors.Is(err, pgx.ErrNoRows) {
		return service.SessionRecord{}, service.ErrInvalidSession
	}
	return session, err
}

// ReplaceSession gives a session a new token and expiry. The previous token stops working.
func (r *Postgres) ReplaceSession(ctx context.Context, previous, next []byte, expiresAt time.Time) error {
	tag, err := r.db.Exec(ctx, `
		UPDATE auth_sessions SET refresh_hash = $2, expires_at = $3
		WHERE refresh_hash = $1 AND expires_at > NOW()
	`, previous, next, expiresAt)
	if err == nil && tag.RowsAffected() == 0 {
		return service.ErrInvalidSession
	}
	return err
}
