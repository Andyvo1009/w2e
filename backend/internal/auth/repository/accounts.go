package repository

import (
	"context"
	"errors"

	"github.com/Andyvo1009/w2e/backend/internal/auth/service"
	"github.com/jackc/pgx/v5"
)

const selectAccount = `
	SELECT id::text, COALESCE(email, ''), COALESCE(full_name, ''), daily_step_goal, onboarded_at, role, created_at
	FROM users
`

func scanAccount(row pgx.CollectableRow) (service.Account, error) {
	var account service.Account
	err := row.Scan(&account.ID, &account.Email, &account.FullName, &account.DailyStepGoal, &account.OnboardedAt, &account.Role, &account.CreatedAt)
	return account, err
}

// FindAccounts matches id exactly when it is set, and otherwise email or name
// against the ILIKE pattern.
func (r *Postgres) FindAccounts(ctx context.Context, pattern string, id *string, limit int) ([]service.Account, error) {
	rows, err := r.db.Query(ctx, selectAccount+`
		WHERE CASE WHEN $2::uuid IS NOT NULL THEN id = $2::uuid
			ELSE email ILIKE $1 OR full_name ILIKE $1 END
		ORDER BY created_at DESC, id DESC
		LIMIT $3
	`, pattern, id, limit)
	if err != nil {
		return nil, err
	}
	return pgx.CollectRows(rows, scanAccount)
}

func (r *Postgres) Account(ctx context.Context, userID string) (service.Account, error) {
	rows, err := r.db.Query(ctx, selectAccount+" WHERE id = $1", userID)
	if err != nil {
		return service.Account{}, err
	}
	account, err := pgx.CollectExactlyOneRow(rows, scanAccount)
	if errors.Is(err, pgx.ErrNoRows) {
		return service.Account{}, service.ErrAccountNotFound
	}
	return account, err
}
