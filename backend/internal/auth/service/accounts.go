package service

import (
	"context"
	"errors"
	"strings"
	"uuid"
)

var ErrAccountNotFound = errors.New("account not found")

// FindAccounts returns up to limit accounts, newest first, whose ID equals query or
// whose email or name contains it, ignoring case. An empty query lists the newest.
func (s *Service) FindAccounts(ctx context.Context, query string, limit int) ([]Account, error) {
	query = strings.TrimSpace(query)
	if parsed, err := uuid.Parse(query); err == nil {
		id := parsed.String()
		return s.store.FindAccounts(ctx, "", &id, limit)
	}
	pattern := strings.NewReplacer(`\`, `\\`, "%", `\%`, "_", `\_`).Replace(query)
	return s.store.FindAccounts(ctx, "%"+pattern+"%", nil, limit)
}

// Account returns ErrAccountNotFound for an unknown user.
func (s *Service) Account(ctx context.Context, userID string) (Account, error) {
	return s.store.Account(ctx, userID)
}
