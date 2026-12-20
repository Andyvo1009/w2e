package auth

import (
	"context"
	"errors"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

var ErrInvalidSession = errors.New("invalid or expired session")

type User struct {
	ID            string `json:"id"`
	Email         string `json:"email"`
	FullName      string `json:"full_name"`
	DailyStepGoal *int32 `json:"daily_step_goal"`
}

type sessionRecord struct {
	ID   string
	User User
}

type PostgresRepo struct {
	db *pgxpool.Pool
}

func NewPostgresRepo(db *pgxpool.Pool) *PostgresRepo {
	return &PostgresRepo{db: db}
}

func (r *PostgresRepo) FindOrCreateByIdentity(ctx context.Context, provider, providerUserID, email, fullName string) (User, error) {
	user, err := r.findIdentity(ctx, provider, providerUserID)
	if !errors.Is(err, pgx.ErrNoRows) {
		return user, err
	}

	tx, err := r.db.Begin(ctx)
	if err != nil {
		return User{}, err
	}
	defer func() { _ = tx.Rollback(ctx) }()

	err = tx.QueryRow(ctx, `
		INSERT INTO users (id, email, full_name)
		VALUES (gen_random_uuid(), NULLIF($1, ''), NULLIF($2, ''))
		RETURNING id::text, COALESCE(email, ''), COALESCE(full_name, ''), daily_step_goal
	`, email, fullName).Scan(&user.ID, &user.Email, &user.FullName, &user.DailyStepGoal)
	if err != nil {
		return User{}, err
	}

	tag, err := tx.Exec(ctx, `
		INSERT INTO auth_identities (id, user_id, provider, provider_user_id, email)
		VALUES (gen_random_uuid(), $1, $2, $3, NULLIF($4, ''))
		ON CONFLICT (provider, provider_user_id) DO NOTHING
	`, user.ID, provider, providerUserID, email)
	if err != nil {
		return User{}, err
	}
	if tag.RowsAffected() == 0 {
		if err := tx.Rollback(ctx); err != nil {
			return User{}, err
		}
		return r.findIdentity(ctx, provider, providerUserID)
	}
	if err := tx.Commit(ctx); err != nil {
		return User{}, err
	}
	return user, nil
}

func (r *PostgresRepo) findIdentity(ctx context.Context, provider, providerUserID string) (User, error) {
	var user User
	err := r.db.QueryRow(ctx, `
		SELECT u.id::text, COALESCE(u.email, ''), COALESCE(u.full_name, ''), u.daily_step_goal
		FROM auth_identities ai
		JOIN users u ON u.id = ai.user_id
		WHERE ai.provider = $1 AND ai.provider_user_id = $2
	`, provider, providerUserID).Scan(&user.ID, &user.Email, &user.FullName, &user.DailyStepGoal)
	return user, err
}

func (r *PostgresRepo) CreateSession(ctx context.Context, userID string, hash []byte, expiresAt time.Time) (string, error) {
	var id string
	err := r.db.QueryRow(ctx, `
		INSERT INTO auth_sessions (id, user_id, refresh_hash, expires_at)
		VALUES (gen_random_uuid(), $1, $2, $3) RETURNING id::text
	`, userID, hash, expiresAt).Scan(&id)
	return id, err
}

func (r *PostgresRepo) RotateSession(ctx context.Context, previous, next []byte) (sessionRecord, error) {
	var session sessionRecord
	err := r.db.QueryRow(ctx, `
		UPDATE auth_sessions s SET refresh_hash = $2
		FROM users u
		WHERE s.refresh_hash = $1 AND s.expires_at > NOW() AND u.id = s.user_id
		RETURNING s.id::text, u.id::text, COALESCE(u.email, ''), COALESCE(u.full_name, ''), u.daily_step_goal
	`, previous, next).Scan(&session.ID, &session.User.ID, &session.User.Email, &session.User.FullName, &session.User.DailyStepGoal)
	if errors.Is(err, pgx.ErrNoRows) {
		return sessionRecord{}, ErrInvalidSession
	}
	return session, err
}

func (r *PostgresRepo) SessionUser(ctx context.Context, sessionID, userID string) (User, error) {
	var user User
	err := r.db.QueryRow(ctx, `
		SELECT u.id::text, COALESCE(u.email, ''), COALESCE(u.full_name, ''), u.daily_step_goal
		FROM auth_sessions s JOIN users u ON u.id = s.user_id
		WHERE s.id = $1 AND u.id = $2 AND s.expires_at > NOW()
	`, sessionID, userID).Scan(&user.ID, &user.Email, &user.FullName, &user.DailyStepGoal)
	if errors.Is(err, pgx.ErrNoRows) {
		return User{}, ErrInvalidSession
	}
	return user, err
}

func (r *PostgresRepo) UpdateProfile(ctx context.Context, userID, fullName string, dailyStepGoal *int32) (User, error) {
	var user User
	err := r.db.QueryRow(ctx, `
		UPDATE users SET full_name = NULLIF($2, ''), daily_step_goal = $3
		WHERE id = $1
		RETURNING id::text, COALESCE(email, ''), COALESCE(full_name, ''), daily_step_goal
	`, userID, fullName, dailyStepGoal).Scan(&user.ID, &user.Email, &user.FullName, &user.DailyStepGoal)
	if errors.Is(err, pgx.ErrNoRows) {
		return User{}, ErrInvalidSession
	}
	return user, err
}

func (r *PostgresRepo) RevokeSession(ctx context.Context, hash []byte) error {
	_, err := r.db.Exec(ctx, `DELETE FROM auth_sessions WHERE refresh_hash = $1`, hash)
	return err
}
