package service

import (
	"context"
	"time"
)

// Store persists auth state and keeps credential and session changes atomic.
type Store interface {
	FindOrCreateByIdentity(ctx context.Context, provider, providerUserID, email, fullName string) (User, error)
	CreateSession(ctx context.Context, userID string, hash []byte, expiresAt time.Time) (string, error)
	RotateSession(ctx context.Context, previous, next []byte) (SessionRecord, error)
	SessionUser(ctx context.Context, sessionID, userID string) (User, Role, error)
	RevokeSession(ctx context.Context, hash []byte) error
	SessionByHash(ctx context.Context, hash []byte) (SessionRecord, error)
	ReplaceSession(ctx context.Context, previous, next []byte, expiresAt time.Time) error

	SaveEmailCode(ctx context.Context, email, purpose string, hash []byte, ttl, cooldown time.Duration) error
	ConsumeEmailCode(ctx context.Context, email, purpose string, hash []byte) error
	EmailPassword(ctx context.Context, email string) (User, *string, error)
	RecordPasswordAttempt(ctx context.Context, emailHash []byte) error
	CreateEmailSession(ctx context.Context, userID string, expectedHash *string, attemptKey, refreshHash []byte, expiresAt time.Time) (string, error)
	SetEmailPassword(ctx context.Context, email string, codeHash []byte, hashPassword func() (string, error)) error

	ClaimAppleNonce(ctx context.Context, hash []byte, expiresAt time.Time) error
	SaveAppleToken(ctx context.Context, userID string, sealed []byte) error
	PendingAppleRevocations(ctx context.Context, retryAfter time.Duration, limit int) ([]AppleRevocation, error)
	FinishAppleRevocation(ctx context.Context, id string) error

	SignInMethods(ctx context.Context, userID string) ([]SignInMethod, error)
	CheckRecentSignIn(ctx context.Context, session SessionRecord, window time.Duration) error
	LinkIdentity(ctx context.Context, session SessionRecord, window time.Duration, identity Identity) error
	LinkEmail(ctx context.Context, session SessionRecord, window time.Duration, email string, codeHash []byte, hashPassword func() (string, error)) error
	RevokeUnusedAppleToken(ctx context.Context, identity Identity) error

	UpdateProfile(ctx context.Context, userID, fullName string, dailyStepGoal *int32) (User, error)
	CompleteOnboarding(ctx context.Context, userID string) (User, error)
	HealthConsent(ctx context.Context, userID string) (HealthConsent, error)
	UpdateHealthConsent(ctx context.Context, userID string, granted bool, version int) (HealthConsent, error)
	DeleteAccount(ctx context.Context, userID, sessionID string) error

	FindAccounts(ctx context.Context, pattern string, id *string, limit int) ([]Account, error)
	Account(ctx context.Context, userID string) (Account, error)
}
