package auth

import (
	"context"
	"crypto/rand"
	"crypto/sha256"
	"errors"
	"strings"
	"time"
	"unicode"
	"unicode/utf8"

	"google.golang.org/api/idtoken"
)

const (
	AccessTTL  = 15 * time.Minute
	refreshTTL = 30 * 24 * time.Hour
)

var (
	ErrInvalidIdentity = errors.New("invalid Google identity")
	ErrInvalidProfile  = errors.New("invalid profile values")
)

type identity struct {
	subject string
	email   string
	name    string
}

type googleVerifier func(context.Context, string) (identity, error)

type Service struct {
	repo   *PostgresRepo
	tokens *TokenManager
	verify googleVerifier
}

type Session struct {
	AccessToken  string `json:"access_token"`
	RefreshToken string `json:"refresh_token"`
	ExpiresIn    int    `json:"expires_in"`
	User         User   `json:"user"`
}

func NewService(repo *PostgresRepo, secret, googleClientID string) *Service {
	return &Service{
		repo:   repo,
		tokens: NewTokenManager(secret, AccessTTL),
		verify: func(ctx context.Context, token string) (identity, error) {
			ctx, cancel := context.WithTimeout(ctx, 8*time.Second)
			defer cancel()

			payload, err := idtoken.Validate(ctx, token, googleClientID)
			if err != nil {
				return identity{}, ErrInvalidIdentity
			}
			if (payload.Issuer != "https://accounts.google.com" && payload.Issuer != "accounts.google.com") || payload.Subject == "" {
				return identity{}, ErrInvalidIdentity
			}
			var email string
			if verified, _ := payload.Claims["email_verified"].(bool); verified {
				email, _ = payload.Claims["email"].(string)
			}
			name, _ := payload.Claims["name"].(string)
			return identity{subject: payload.Subject, email: email, name: name}, nil
		},
	}
}

func (s *Service) SignIn(ctx context.Context, token string) (Session, error) {
	identity, err := s.verify(ctx, token)
	if err != nil {
		return Session{}, err
	}
	user, err := s.repo.FindOrCreateByIdentity(ctx, "google", identity.subject, identity.email, identity.name)
	if err != nil {
		return Session{}, err
	}
	return s.startSession(ctx, user)
}

func (s *Service) startSession(ctx context.Context, user User) (Session, error) {
	refresh := rand.Text()
	id, err := s.repo.CreateSession(ctx, user.ID, tokenHash(refresh), time.Now().Add(refreshTTL))
	if err != nil {
		return Session{}, err
	}
	return s.session(user, id, refresh)
}

func (s *Service) Refresh(ctx context.Context, previous string) (Session, error) {
	refresh := rand.Text()
	record, err := s.repo.RotateSession(ctx, tokenHash(previous), tokenHash(refresh))
	if err != nil {
		return Session{}, err
	}
	return s.session(record.User, record.ID, refresh)
}

func (s *Service) Logout(ctx context.Context, refresh string) error {
	return s.repo.RevokeSession(ctx, tokenHash(refresh))
}

func (s *Service) Authenticate(ctx context.Context, access string) (User, error) {
	claims, err := s.tokens.Parse(access)
	if err != nil {
		return User{}, ErrInvalidSession
	}
	return s.repo.SessionUser(ctx, claims.SessionID, claims.Subject)
}

func (s *Service) UpdateProfile(ctx context.Context, userID, fullName string, dailyStepGoal *int32) (User, error) {
	fullName = strings.TrimSpace(fullName)
	if utf8.RuneCountInString(fullName) > 100 || strings.ContainsFunc(fullName, unicode.IsControl) ||
		(dailyStepGoal != nil && *dailyStepGoal <= 0) {
		return User{}, ErrInvalidProfile
	}
	return s.repo.UpdateProfile(ctx, userID, fullName, dailyStepGoal)
}

func (s *Service) session(user User, id, refresh string) (Session, error) {
	access, err := s.tokens.Issue(user.ID, id)
	if err != nil {
		return Session{}, err
	}
	return Session{AccessToken: access, RefreshToken: refresh, ExpiresIn: int(AccessTTL.Seconds()), User: user}, nil
}

func tokenHash(token string) []byte {
	hash := sha256.Sum256([]byte(token))
	return hash[:]
}
