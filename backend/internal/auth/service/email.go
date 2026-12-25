package service

import (
	"context"
	"crypto/hmac"
	"crypto/rand"
	"crypto/sha256"
	"errors"
	"fmt"
	"math/big"
	"net/mail"
	"strings"
	"time"
)

var (
	ErrInvalidEmail  = errors.New("invalid email address")
	ErrInvalidCode   = errors.New("invalid or expired email code")
	ErrEmailLimited  = errors.New("email code requested too recently")
	ErrEmailDelivery = errors.New("email delivery unavailable")
)

const (
	emailCodeTTL      = 10 * time.Minute
	emailCooldown     = time.Minute
	EmailSignInCode   = "sign_in"
	EmailPasswordCode = "password"
	EmailLinkCode     = "link"
)

type EmailSender interface {
	SendCode(ctx context.Context, email, code string) error
}

type EmailSignIn struct {
	service *Service
	sender  EmailSender
	key     []byte
}

func NewEmailSignIn(service *Service, sender EmailSender, secret string) *EmailSignIn {
	return &EmailSignIn{service: service, sender: sender, key: []byte(secret)}
}

func (e *EmailSignIn) RequestCode(ctx context.Context, address string) error {
	return e.requestCode(ctx, address, EmailSignInCode)
}

func (e *EmailSignIn) RequestPasswordCode(ctx context.Context, address string) error {
	return e.requestCode(ctx, address, EmailPasswordCode)
}

func (e *EmailSignIn) requestCode(ctx context.Context, address, purpose string) error {
	email, err := normalizeEmail(address)
	if err != nil {
		return err
	}
	number, err := rand.Int(rand.Reader, big.NewInt(100_000_000))
	if err != nil {
		return err
	}
	code := fmt.Sprintf("%08d", number.Int64())
	hash := e.codeHash(purpose, email, code)
	if err := e.service.store.SaveEmailCode(ctx, email, purpose, hash, emailCodeTTL, emailCooldown); err != nil {
		return err
	}
	if err := e.sender.SendCode(ctx, email, code); err != nil {
		return ErrEmailDelivery
	}
	return nil
}

func (e *EmailSignIn) Verify(ctx context.Context, address, code string) (Session, error) {
	email, err := normalizeEmail(address)
	if err != nil {
		return Session{}, err
	}
	if len(code) != 8 || strings.Trim(code, "0123456789") != "" {
		return Session{}, ErrInvalidCode
	}
	err = e.service.store.ConsumeEmailCode(ctx, email, EmailSignInCode, e.codeHash(EmailSignInCode, email, code))
	if err != nil {
		return Session{}, err
	}
	user, err := e.service.store.FindOrCreateByIdentity(ctx, "email", email, email, "")
	if err != nil {
		return Session{}, err
	}
	session, err := e.service.startEmailSession(ctx, email, user, nil)
	if errors.Is(err, ErrInvalidCredentials) {
		return Session{}, ErrInvalidCode
	}
	return session, err
}

func normalizeEmail(input string) (string, error) {
	input = strings.TrimSpace(input)
	address, err := mail.ParseAddress(input)
	if err != nil || address.Name != "" || address.Address != input || len(input) > 254 {
		return "", ErrInvalidEmail
	}
	return strings.ToLower(input), nil
}

func (e *EmailSignIn) codeHash(purpose, email, code string) []byte {
	mac := hmac.New(sha256.New, e.key)
	domain := "walk-earn/email-sign-in"
	switch purpose {
	case EmailPasswordCode:
		domain = "walk-earn/email-password"
	case EmailLinkCode:
		domain = "walk-earn/email-link"
	}
	mac.Write([]byte(domain + "\x00" + email + "\x00" + code))
	return mac.Sum(nil)
}
