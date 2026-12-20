package auth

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

	"github.com/jackc/pgx/v5"
)

var (
	ErrInvalidEmail  = errors.New("invalid email address")
	ErrInvalidCode   = errors.New("invalid or expired email code")
	ErrEmailLimited  = errors.New("email code requested too recently")
	ErrEmailDelivery = errors.New("email delivery unavailable")
)

const (
	emailCodeTTL  = 10 * time.Minute
	emailCooldown = time.Minute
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
	email, err := normalizeEmail(address)
	if err != nil {
		return err
	}
	number, err := rand.Int(rand.Reader, big.NewInt(100_000_000))
	if err != nil {
		return err
	}
	code := fmt.Sprintf("%08d", number.Int64())
	hash := e.codeHash(email, code)
	if err := e.service.repo.saveEmailCode(ctx, email, hash); err != nil {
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
	err = e.service.repo.consumeEmailCode(ctx, email, e.codeHash(email, code))
	if err != nil {
		return Session{}, err
	}
	user, err := e.service.repo.FindOrCreateByIdentity(ctx, "email", email, email, "")
	if err != nil {
		return Session{}, err
	}
	return e.service.startSession(ctx, user)
}

func normalizeEmail(input string) (string, error) {
	input = strings.TrimSpace(input)
	address, err := mail.ParseAddress(input)
	if err != nil || address.Name != "" || address.Address != input || len(input) > 254 {
		return "", ErrInvalidEmail
	}
	return strings.ToLower(input), nil
}

func (e *EmailSignIn) codeHash(email, code string) []byte {
	mac := hmac.New(sha256.New, e.key)
	mac.Write([]byte("walk-earn/email-sign-in\x00" + email + "\x00" + code))
	return mac.Sum(nil)
}

func (r *PostgresRepo) saveEmailCode(ctx context.Context, email string, hash []byte) error {
	tag, err := r.db.Exec(ctx, `
		INSERT INTO auth_email_codes (email, code_hash, expires_at, next_send_at, attempts_remaining)
		VALUES ($1, $2, NOW() + make_interval(secs => $3), NOW() + make_interval(secs => $4), 5)
		ON CONFLICT (email) DO UPDATE SET
			code_hash = EXCLUDED.code_hash,
			expires_at = EXCLUDED.expires_at,
			next_send_at = EXCLUDED.next_send_at,
			attempts_remaining = EXCLUDED.attempts_remaining
		WHERE auth_email_codes.next_send_at <= NOW()
	`, email, hash, emailCodeTTL.Seconds(), emailCooldown.Seconds())
	if err == nil && tag.RowsAffected() == 0 {
		return ErrEmailLimited
	}
	return err
}

func (r *PostgresRepo) consumeEmailCode(ctx context.Context, email string, hash []byte) error {
	var matched bool
	err := r.db.QueryRow(ctx, `
		UPDATE auth_email_codes
		SET attempts_remaining = CASE WHEN code_hash = $2 THEN 0 ELSE attempts_remaining - 1 END
		WHERE email = $1 AND expires_at > NOW() AND attempts_remaining > 0
		RETURNING code_hash = $2
	`, email, hash).Scan(&matched)
	if errors.Is(err, pgx.ErrNoRows) || (err == nil && !matched) {
		return ErrInvalidCode
	}
	return err
}
