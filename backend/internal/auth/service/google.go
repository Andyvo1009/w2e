package service

import (
	"context"
	"errors"
	"time"

	"google.golang.org/api/idtoken"
)

var ErrInvalidIdentity = errors.New("invalid Google identity")

type GoogleIdentity struct {
	Subject string
	Email   string
	Name    string
}

type GoogleVerifier func(context.Context, string) (GoogleIdentity, error)

func NewGoogleVerifier(googleClientID string) GoogleVerifier {
	return func(ctx context.Context, token string) (GoogleIdentity, error) {
		ctx, cancel := context.WithTimeout(ctx, 8*time.Second)
		defer cancel()

		payload, err := idtoken.Validate(ctx, token, googleClientID)
		if err != nil {
			return GoogleIdentity{}, ErrInvalidIdentity
		}
		if (payload.Issuer != "https://accounts.google.com" && payload.Issuer != "accounts.google.com") || payload.Subject == "" {
			return GoogleIdentity{}, ErrInvalidIdentity
		}
		var email string
		if verified, _ := payload.Claims["email_verified"].(bool); verified {
			email, _ = payload.Claims["email"].(string)
		}
		name, _ := payload.Claims["name"].(string)
		return GoogleIdentity{Subject: payload.Subject, Email: email, Name: name}, nil
	}
}

func (s *Service) SignIn(ctx context.Context, token string) (Session, error) {
	identity, err := s.verify(ctx, token)
	if err != nil {
		return Session{}, err
	}
	user, err := s.store.FindOrCreateByIdentity(ctx, "google", identity.Subject, identity.Email, identity.Name)
	if err != nil {
		return Session{}, err
	}
	return s.startSession(ctx, user)
}
