package service

import (
	"context"
	"crypto/rand"
	"errors"
	"time"
)

// OperatorSessionTTL is how long an operator stays signed in to the admin pages.
const OperatorSessionTTL = 12 * time.Hour

// ErrNotOperator means the account is real but has no operator access.
var ErrNotOperator = errors.New("account is not an operator")

// StartOperatorSession turns a completed sign-in into a shorter session that the
// admin pages keep in a cookie. Without operator access, the sign-in ends instead.
func (s *Service) StartOperatorSession(ctx context.Context, signIn Session) (string, error) {
	record, err := s.Authenticate(ctx, signIn.AccessToken)
	if err != nil {
		return "", err
	}
	if record.Role != RoleOperator {
		if err := s.Logout(ctx, signIn.RefreshToken); err != nil {
			return "", err
		}
		return "", ErrNotOperator
	}
	token := rand.Text()
	expiresAt := time.Now().Add(OperatorSessionTTL)
	if err := s.store.ReplaceSession(ctx, tokenHash(signIn.RefreshToken), tokenHash(token), expiresAt); err != nil {
		return "", err
	}
	return token, nil
}

// OperatorSession checks a cookie token. It reads the role from the database, so
// revoked operator access applies from the next request. Logout ends the session.
func (s *Service) OperatorSession(ctx context.Context, token string) (SessionRecord, error) {
	record, err := s.store.SessionByHash(ctx, tokenHash(token))
	if err != nil {
		return SessionRecord{}, err
	}
	if record.Role != RoleOperator {
		return SessionRecord{}, ErrNotOperator
	}
	return record, nil
}
