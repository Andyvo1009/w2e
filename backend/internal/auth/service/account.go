package service

import (
	"context"
	"errors"
	"strings"
	"unicode"
	"unicode/utf8"
)

const healthConsentVersion = 1

var (
	ErrInvalidProfile        = errors.New("invalid profile values")
	ErrInvalidConsentVersion = errors.New("invalid health consent version")
)

func (s *Service) HealthConsent(ctx context.Context, userID string) (HealthConsent, error) {
	return s.store.HealthConsent(ctx, userID)
}

// StepSharingAllowed reports whether the user has granted the current consent version.
func (s *Service) StepSharingAllowed(ctx context.Context, userID string) (bool, error) {
	consent, err := s.store.HealthConsent(ctx, userID)
	if err != nil {
		return false, err
	}
	return consent.Status == "granted" && consent.PolicyVersion != nil && *consent.PolicyVersion == healthConsentVersion, nil
}

func (s *Service) UpdateHealthConsent(ctx context.Context, userID string, granted bool, version *int) (HealthConsent, error) {
	if granted && (version == nil || *version != healthConsentVersion) {
		return HealthConsent{}, ErrInvalidConsentVersion
	}
	return s.store.UpdateHealthConsent(ctx, userID, granted, healthConsentVersion)
}

func (s *Service) DeleteAccount(ctx context.Context, userID, sessionID string) error {
	return s.store.DeleteAccount(ctx, userID, sessionID)
}

func (s *Service) UpdateProfile(ctx context.Context, userID, fullName string, dailyStepGoal *int32) (User, error) {
	fullName = strings.TrimSpace(fullName)
	if utf8.RuneCountInString(fullName) > 100 || strings.ContainsFunc(fullName, unicode.IsControl) ||
		(dailyStepGoal != nil && *dailyStepGoal <= 0) {
		return User{}, ErrInvalidProfile
	}
	return s.store.UpdateProfile(ctx, userID, fullName, dailyStepGoal)
}

// CompleteOnboarding records that the user finished or skipped through the first-time setup.
func (s *Service) CompleteOnboarding(ctx context.Context, userID string) (User, error) {
	return s.store.CompleteOnboarding(ctx, userID)
}
