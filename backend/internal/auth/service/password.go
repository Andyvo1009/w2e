package service

import (
	"context"
	"crypto/rand"
	"crypto/subtle"
	"encoding/base64"
	"errors"
	"strings"
	"time"
	"unicode/utf8"

	"golang.org/x/crypto/argon2"
	"golang.org/x/text/unicode/norm"
)

const (
	passwordMinLength = 15
	passwordMaxLength = 128

	passwordHashPrefix = "$argon2id$v=19$m=19456,t=2,p=1$"
	passwordMemory     = 19 * 1024
	passwordIterations = 2
	passwordThreads    = 1
	passwordSaltSize   = 16
	passwordHashSize   = 32
)

var (
	ErrInvalidPassword    = errors.New("invalid password length")
	ErrInvalidCredentials = errors.New("invalid email or password")
	ErrPasswordLimited    = errors.New("too many password sign-in attempts")
	ErrPasswordBusy       = errors.New("password service busy")
)

func (s *Service) SignInWithPassword(ctx context.Context, address, password string) (Session, error) {
	email, err := normalizeEmail(address)
	password = norm.NFC.String(password)
	if err != nil || !validPassword(password) {
		return Session{}, ErrInvalidCredentials
	}
	release, err := s.reservePasswordWork()
	if err != nil {
		return Session{}, err
	}
	defer release()
	if err := s.store.RecordPasswordAttempt(ctx, PasswordAttemptKey(email)); err != nil {
		return Session{}, err
	}

	user, hash, err := s.store.EmailPassword(ctx, email)
	if err != nil {
		return Session{}, err
	}
	if !matchesPassword(password, hash) {
		return Session{}, ErrInvalidCredentials
	}
	return s.startEmailSession(ctx, email, user, hash)
}

func (e *EmailSignIn) SetPassword(ctx context.Context, address, code, password string) error {
	return e.withPasswordCode(EmailPasswordCode, address, code, password, func(email string, codeHash []byte, hash func() (string, error)) error {
		return e.service.store.SetEmailPassword(ctx, email, codeHash, hash)
	})
}

// withPasswordCode checks the shape of a code and a new password before save uses the code.
func (e *EmailSignIn) withPasswordCode(
	purpose, address, code, password string, save func(email string, codeHash []byte, hash func() (string, error)) error,
) error {
	email, err := normalizeEmail(address)
	if err != nil || len(code) != 8 || strings.Trim(code, "0123456789") != "" {
		return ErrInvalidCode
	}
	password = norm.NFC.String(password)
	if !validPassword(password) {
		return ErrInvalidPassword
	}
	release, err := e.service.reservePasswordWork()
	if err != nil {
		return err
	}
	defer release()

	return save(email, e.codeHash(purpose, email, code), func() (string, error) {
		return hashPassword(password)
	})
}

func validPassword(password string) bool {
	length := utf8.RuneCountInString(password)
	return length >= passwordMinLength && length <= passwordMaxLength
}

func (s *Service) reservePasswordWork() (func(), error) {
	select {
	case s.passwordWork <- struct{}{}:
		return func() { <-s.passwordWork }, nil
	default:
		return nil, ErrPasswordBusy
	}
}

func hashPassword(password string) (string, error) {
	salt := make([]byte, passwordSaltSize)
	if _, err := rand.Read(salt); err != nil {
		return "", err
	}
	hash := derivePasswordHash(password, salt)
	return passwordHashPrefix + base64.RawStdEncoding.EncodeToString(salt) + "$" +
		base64.RawStdEncoding.EncodeToString(hash), nil
}

func matchesPassword(password string, encoded *string) bool {
	salt := make([]byte, passwordSaltSize)
	expected := make([]byte, passwordHashSize)
	configured := false
	if encoded != nil {
		payload, versionOK := strings.CutPrefix(*encoded, passwordHashPrefix)
		saltText, hashText, pairOK := strings.Cut(payload, "$")
		if versionOK && pairOK {
			decodedSalt, saltErr := base64.RawStdEncoding.DecodeString(saltText)
			decodedHash, hashErr := base64.RawStdEncoding.DecodeString(hashText)
			if saltErr == nil && hashErr == nil && len(decodedSalt) == passwordSaltSize && len(decodedHash) == passwordHashSize {
				salt, expected, configured = decodedSalt, decodedHash, true
			}
		}
	}
	// Unknown and legacy accounts incur the same Argon2id work as password accounts.
	return subtle.ConstantTimeCompare(derivePasswordHash(password, salt), expected) == 1 && configured
}

func derivePasswordHash(password string, salt []byte) []byte {
	return argon2.IDKey([]byte(password), salt, passwordIterations, passwordMemory, passwordThreads, passwordHashSize)
}

// startEmailSession issues a session for a verified email address and clears its
// password attempt count, so successful sign-ins do not count toward the limit.
func (s *Service) startEmailSession(ctx context.Context, email string, user User, passwordHash *string) (Session, error) {
	refresh := rand.Text()
	id, err := s.store.CreateEmailSession(
		ctx, user.ID, passwordHash, PasswordAttemptKey(email), tokenHash(refresh), time.Now().Add(refreshTTL),
	)
	if err != nil {
		return Session{}, err
	}
	return s.session(user, id, refresh)
}

// PasswordAttemptKey identifies the attempt record for a normalized address.
func PasswordAttemptKey(email string) []byte {
	return tokenHash(email)
}
