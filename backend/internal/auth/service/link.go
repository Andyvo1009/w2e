package service

import (
	"context"
	"errors"
	"log"
	"time"
)

// recentSignIn is how long after signing in a session may add a sign-in method.
// Refreshing a session does not extend it.
const recentSignIn = 15 * time.Minute

var (
	ErrSignInTooOld = errors.New("a recent sign-in is required")
	// ErrIdentityTaken may only be shown to someone who proved that they own the identity.
	ErrIdentityTaken = errors.New("identity belongs to another account")
	ErrMethodInUse   = errors.New("account already has another identity for this method")
)

// SignInMethod is one way to sign in to an account.
type SignInMethod struct {
	Provider string `json:"provider"`
	Email    string `json:"email"`
}

// Identity is a sign-in identity whose owner was verified.
type Identity struct {
	Provider string
	Subject  string
	Email    string
	// AppleToken is the encrypted refresh token of an Apple identity.
	AppleToken []byte
}

func (s *Service) SignInMethods(ctx context.Context, userID string) ([]SignInMethod, error) {
	return s.store.SignInMethods(ctx, userID)
}

// CheckRecentSignIn returns ErrSignInTooOld when the session may not add a sign-in method.
// The store checks again when it links, so this only avoids needless work.
func (s *Service) CheckRecentSignIn(ctx context.Context, session SessionRecord) error {
	return s.store.CheckRecentSignIn(ctx, session, recentSignIn)
}

// LinkGoogle adds a Google account as a sign-in method of the session's user.
func (s *Service) LinkGoogle(ctx context.Context, session SessionRecord, token string) error {
	identity, err := s.verify(ctx, token)
	if err != nil {
		return err
	}
	return s.store.LinkIdentity(ctx, session, recentSignIn, Identity{
		Provider: "google", Subject: identity.Subject, Email: identity.Email,
	})
}

// Link adds an Apple account as a sign-in method of the session's user.
func (a *AppleSignIn) Link(ctx context.Context, session SessionRecord, credential AppleCredential) error {
	identity, err := a.confirm(ctx, credential)
	if err != nil {
		return err
	}
	err = a.service.store.LinkIdentity(ctx, session, recentSignIn, identity)
	if errors.Is(err, ErrInvalidSession) || errors.Is(err, ErrSignInTooOld) || errors.Is(err, ErrMethodInUse) {
		// Apple authorized Dibo for an identity that no account uses.
		if queueErr := a.service.store.RevokeUnusedAppleToken(ctx, identity); queueErr != nil {
			log.Printf("queue unused Apple token: %v", queueErr)
		}
		a.RevokeSoon()
	}
	return err
}

// RequestLinkCode sends a code to an address without telling whether it has an account.
func (e *EmailSignIn) RequestLinkCode(ctx context.Context, address string) error {
	return e.requestCode(ctx, address, EmailLinkCode)
}

// Link adds an email address and password as a sign-in method of the session's user.
func (e *EmailSignIn) Link(ctx context.Context, session SessionRecord, address, code, password string) error {
	return e.withPasswordCode(EmailLinkCode, address, code, password, func(email string, codeHash []byte, hash func() (string, error)) error {
		return e.service.store.LinkEmail(ctx, session, recentSignIn, email, codeHash, hash)
	})
}
