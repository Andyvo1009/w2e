package service

import (
	"context"
	"crypto/rand"
	"crypto/sha256"
	"errors"
	"time"
)

const (
	accessTTL  = 15 * time.Minute
	refreshTTL = 30 * 24 * time.Hour
)

var ErrInvalidSession = errors.New("invalid or expired session")

type Service struct {
	store        Store
	tokens       *TokenManager
	verify       GoogleVerifier
	passwordWork chan struct{}
}

func New(store Store, secret string, verify GoogleVerifier) *Service {
	return &Service{
		store:        store,
		tokens:       NewTokenManager(secret, accessTTL),
		verify:       verify,
		passwordWork: make(chan struct{}, 4),
	}
}

func (s *Service) startSession(ctx context.Context, user User) (Session, error) {
	refresh := rand.Text()
	id, err := s.store.CreateSession(ctx, user.ID, tokenHash(refresh), time.Now().Add(refreshTTL))
	if err != nil {
		return Session{}, err
	}
	return s.session(user, id, refresh)
}

func (s *Service) Refresh(ctx context.Context, previous string) (Session, error) {
	refresh := rand.Text()
	record, err := s.store.RotateSession(ctx, tokenHash(previous), tokenHash(refresh))
	if err != nil {
		return Session{}, err
	}
	return s.session(record.User, record.ID, refresh)
}

func (s *Service) Logout(ctx context.Context, refresh string) error {
	return s.store.RevokeSession(ctx, tokenHash(refresh))
}

func (s *Service) Authenticate(ctx context.Context, access string) (SessionRecord, error) {
	claims, err := s.tokens.Parse(access)
	if err != nil {
		return SessionRecord{}, ErrInvalidSession
	}
	user, role, err := s.store.SessionUser(ctx, claims.SessionID, claims.Subject)
	return SessionRecord{ID: claims.SessionID, User: user, Role: role}, err
}

func (s *Service) session(user User, id, refresh string) (Session, error) {
	access, err := s.tokens.Issue(user.ID, id)
	if err != nil {
		return Session{}, err
	}
	return Session{AccessToken: access, RefreshToken: refresh, ExpiresIn: int(accessTTL.Seconds()), User: user}, nil
}

func tokenHash(token string) []byte {
	hash := sha256.Sum256([]byte(token))
	return hash[:]
}
