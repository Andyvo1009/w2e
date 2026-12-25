package service

import (
	"context"
	"crypto/sha256"
	"crypto/subtle"
	"encoding/hex"
	"errors"
	"fmt"
	"log"
	"time"
)

// ErrAppleUnavailable means that Apple could not be reached or refused this server's
// credentials, so the identity is neither confirmed nor rejected.
var ErrAppleUnavailable = errors.New("sign in with Apple is unavailable")

const (
	// Shorter than the app's own request timeout.
	appleSignInTimeout = 8 * time.Second
	appleRevokeTimeout = 5 * time.Second
	appleRevokeRetry   = 10 * time.Minute
	appleRevokeBatch   = 100
)

type AppleSignIn struct {
	service *Service
	client  *appleClient
	sealer  *tokenSealer
	wake    chan struct{}
}

// AppleCredential is what the app received from Apple. Every field is untrusted.
type AppleCredential struct {
	IdentityToken     string
	AuthorizationCode string
	// Nonce is the random value whose SHA-256 the app gave to Apple.
	Nonce string
	// FullName is empty unless this is the user's first authorization.
	FullName string
}

type AppleRevocation struct {
	ID           string
	RefreshToken []byte
}

// NewAppleSignIn returns nil without an error when Apple sign-in is not configured.
func NewAppleSignIn(service *Service, cfg AppleConfig) (*AppleSignIn, error) {
	if cfg == (AppleConfig{}) {
		return nil, nil
	}
	if cfg.ClientID == "" || cfg.TeamID == "" || cfg.KeyID == "" || cfg.PrivateKey == "" || cfg.TokenKey == "" {
		return nil, errors.New("APPLE_CLIENT_ID, APPLE_TEAM_ID, APPLE_KEY_ID, APPLE_PRIVATE_KEY and APPLE_TOKEN_KEY must all be set")
	}
	client, err := newAppleClient(cfg)
	if err != nil {
		return nil, err
	}
	sealer, err := newTokenSealer(cfg.TokenKey)
	if err != nil {
		return nil, err
	}
	return &AppleSignIn{service: service, client: client, sealer: sealer, wake: make(chan struct{}, 1)}, nil
}

// SignIn finds or creates the account for an Apple subject. An account is never matched by email.
func (a *AppleSignIn) SignIn(ctx context.Context, credential AppleCredential) (Session, error) {
	identity, err := a.confirm(ctx, credential)
	if err != nil {
		return Session{}, err
	}
	// The app asks for a name later, so an unusable one does not stop the sign-in.
	name, _ := cleanFullName(credential.FullName)
	user, err := a.service.store.FindOrCreateByIdentity(ctx, identity.Provider, identity.Subject, identity.Email, name)
	if err != nil {
		return Session{}, err
	}
	if err := a.service.store.SaveAppleToken(ctx, user.ID, identity.AppleToken); err != nil {
		return Session{}, err
	}
	return a.service.startSession(ctx, user)
}

// confirm verifies the credential, uses its nonce and exchanges its code.
func (a *AppleSignIn) confirm(ctx context.Context, credential AppleCredential) (Identity, error) {
	appleCtx, cancel := context.WithTimeout(ctx, appleSignInTimeout)
	defer cancel()

	claims, err := a.client.verify(appleCtx, credential.IdentityToken)
	if err != nil {
		return Identity{}, err
	}
	hash := sha256.Sum256([]byte(credential.Nonce))
	if subtle.ConstantTimeCompare([]byte(hex.EncodeToString(hash[:])), []byte(claims.Nonce)) != 1 {
		return Identity{}, ErrInvalidIdentity
	}
	// Claimed before the code is spent, so a captured request cannot be sent again.
	if err := a.service.store.ClaimAppleNonce(ctx, hash[:], claims.ExpiresAt.Time); err != nil {
		return Identity{}, err
	}
	refresh, err := a.client.exchange(appleCtx, credential.AuthorizationCode, claims.Subject)
	if err != nil {
		return Identity{}, err
	}
	identity := Identity{Provider: "apple", Subject: claims.Subject, AppleToken: a.sealer.seal(refresh)}
	if claims.EmailVerified {
		identity.Email = claims.Email
	}
	return identity, nil
}

// RevokeSoon asks RevokeEvery to run now, so deleting an account does not wait for Apple.
func (a *AppleSignIn) RevokeSoon() {
	select {
	case a.wake <- struct{}{}:
	default: // a run is already due
	}
}

// RevokeEvery revokes the tokens of deleted accounts now, after each deletion and at each
// interval until ctx ends.
func (a *AppleSignIn) RevokeEvery(ctx context.Context, interval time.Duration) {
	ticker := time.NewTicker(interval)
	defer ticker.Stop()
	for {
		if err := a.RevokePending(ctx); err != nil && ctx.Err() == nil {
			log.Printf("revoke Apple tokens: %v", err)
		}
		select {
		case <-ctx.Done():
			return
		case <-ticker.C:
		case <-a.wake:
		}
	}
}

// RevokePending tries each waiting token once. A token stays until Apple confirms.
func (a *AppleSignIn) RevokePending(ctx context.Context) error {
	pending, err := a.service.store.PendingAppleRevocations(ctx, appleRevokeRetry, appleRevokeBatch)
	if err != nil {
		return err
	}
	var failed int
	var last error
	for _, revocation := range pending {
		if err := a.revoke(ctx, revocation); err != nil {
			failed, last = failed+1, err
		}
	}
	if failed > 0 {
		return fmt.Errorf("%d of %d left to retry: %w", failed, len(pending), last)
	}
	return nil
}

func (a *AppleSignIn) revoke(ctx context.Context, revocation AppleRevocation) error {
	token, err := a.sealer.open(revocation.RefreshToken)
	if err != nil {
		return err
	}
	revokeCtx, cancel := context.WithTimeout(ctx, appleRevokeTimeout)
	defer cancel()
	if err := a.client.revoke(revokeCtx, token); err != nil {
		return err
	}
	return a.service.store.FinishAppleRevocation(ctx, revocation.ID)
}
