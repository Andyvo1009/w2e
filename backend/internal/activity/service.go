package activity

import (
	"context"
	"errors"
	"fmt"
	"time"
	_ "time/tzdata" // minimal server images may lack time zone data
)

const (
	maxBackfillDays = 7 // provisional until the pilot sync window is approved
	maxClockSkew    = 5 * time.Minute
)

var (
	ErrInvalidReport   = errors.New("invalid step report")
	ErrConsentRequired = errors.New("step sharing consent required")
)

// ConsentChecker reports whether a user currently allows the app to collect their steps.
type ConsentChecker interface {
	StepSharingAllowed(ctx context.Context, userID string) (bool, error)
}

type Service struct {
	repo     *PostgresRepo
	consent  ConsentChecker
	location *time.Location
	now      func() time.Time
}

func NewService(repo *PostgresRepo, consent ConsentChecker) (*Service, error) {
	location, err := time.LoadLocation("Asia/Ho_Chi_Minh")
	if err != nil {
		return nil, err
	}
	return &Service{repo: repo, consent: consent, location: location, now: time.Now}, nil
}

func (s *Service) Sync(ctx context.Context, userID, source, deviceID string, reports []Report) ([]DailySteps, error) {
	if err := s.validate(source, reports); err != nil {
		return nil, err
	}
	// Steps are stored only while consent is granted. A withdrawal that commits
	// during this request applies from the next sync; stored totals are kept.
	allowed, err := s.consent.StepSharingAllowed(ctx, userID)
	if err != nil {
		return nil, fmt.Errorf("check step consent: %w", err)
	}
	if !allowed {
		return nil, ErrConsentRequired
	}
	return s.repo.SaveReports(ctx, userID, source, deviceID, reports)
}

func (s *Service) Today(ctx context.Context, userID string) (time.Time, *DailySteps, error) {
	day := s.today()
	steps, err := s.repo.DailySteps(ctx, userID, day)
	return day, steps, err
}

func (s *Service) validate(source string, reports []Report) error {
	if source != "healthkit" && source != "health_connect" {
		return ErrInvalidReport
	}
	if len(reports) == 0 || len(reports) > maxBackfillDays+1 {
		return ErrInvalidReport
	}
	now, today := s.now(), s.today()
	oldest := today.AddDate(0, 0, -maxBackfillDays)
	seen := make(map[time.Time]bool, len(reports))
	for _, report := range reports {
		year, month, day := report.Day.Date()
		startOfDay := time.Date(year, month, day, 0, 0, 0, 0, s.location)
		switch {
		case report.Steps < 0,
			report.Day.After(today), report.Day.Before(oldest),
			report.ObservedAt.After(now.Add(maxClockSkew)),
			report.ObservedAt.Before(startOfDay),
			seen[report.Day]:
			return ErrInvalidReport
		}
		seen[report.Day] = true
	}
	return nil
}

// today returns the current day in Vietnam as midnight UTC, the way pgx reads a DATE.
func (s *Service) today() time.Time {
	year, month, day := s.now().In(s.location).Date()
	return time.Date(year, month, day, 0, 0, 0, 0, time.UTC)
}
