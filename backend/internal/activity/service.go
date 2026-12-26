package activity

import (
	"context"
	"errors"
	"fmt"
	"time"
	_ "time/tzdata" // minimal server images may lack time zone data
	"unicode/utf8"

	"github.com/Andyvo1009/w2e/backend/internal/earning"
	"github.com/Andyvo1009/w2e/backend/internal/wallet"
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

// PointsAwarder records points for reconciled daily totals.
type PointsAwarder interface {
	AwardDays(ctx context.Context, userID string, totals []earning.DayTotal) ([]earning.Award, error)
	DayAward(ctx context.Context, userID string, day time.Time) (*earning.Award, error)
	Hold(ctx context.Context, userID string) (wallet.Hold, error)
}

type Service struct {
	repo     *PostgresRepo
	consent  ConsentChecker
	awarder  PointsAwarder
	location *time.Location
	now      func() time.Time
}

func NewService(repo *PostgresRepo, consent ConsentChecker, awarder PointsAwarder) (*Service, error) {
	location, err := time.LoadLocation("Asia/Ho_Chi_Minh")
	if err != nil {
		return nil, err
	}
	return &Service{repo: repo, consent: consent, awarder: awarder, location: location, now: time.Now}, nil
}

// Sync saves the reported days and awards points for their eligible steps.
func (s *Service) Sync(ctx context.Context, userID, source, deviceID string, reports []Report) (SyncResult, error) {
	if err := s.validate(source, reports); err != nil {
		return SyncResult{}, err
	}
	// Steps are stored only while consent is granted. A withdrawal that commits
	// during this request applies from the next sync; stored totals are kept.
	allowed, err := s.consent.StepSharingAllowed(ctx, userID)
	if err != nil {
		return SyncResult{}, fmt.Errorf("check step consent: %w", err)
	}
	if !allowed {
		return SyncResult{}, ErrConsentRequired
	}
	totals, rejected, err := s.repo.SaveReports(ctx, userID, source, deviceID, reports, func(report Report, previous *Report) []Rule {
		return brokenRules(report, previous, s.location)
	})
	if err != nil {
		return SyncResult{}, err
	}

	// Points are awarded after the steps commit. If this fails, the client's retry
	// replays the same totals and the award is recomputed without double credit.
	dayTotals := make([]earning.DayTotal, len(totals))
	for i, total := range totals {
		dayTotals[i] = earning.DayTotal{Day: total.Day, Steps: total.Steps}
	}
	awards, err := s.awarder.AwardDays(ctx, userID, dayTotals)
	if err != nil {
		return SyncResult{}, fmt.Errorf("award points: %w", err)
	}
	points := make(map[string]int32, len(awards))
	for _, award := range awards {
		points[award.Day.Format(time.DateOnly)] = award.Points
	}
	summaries := make([]DaySummary, len(totals))
	for i, total := range totals {
		summaries[i].DailySteps = total
		if value, ok := points[total.Day.Format(time.DateOnly)]; ok {
			summaries[i].Points = &value
		}
	}
	return SyncResult{Days: summaries, Rejected: rejected}, nil
}

// Flags returns a page of flags for operators; see PostgresRepo.Flags.
func (s *Service) Flags(ctx context.Context, reviewed bool, before int64, limit int) ([]Flag, error) {
	return s.repo.Flags(ctx, reviewed, before, limit)
}

// ReviewFlag records an operator's decision. It does not change steps or points, and it
// does not decide a hold; a cleared flag only stops counting towards a new one.
func (s *Service) ReviewFlag(ctx context.Context, flagID int64, review Review) (Review, error) {
	return s.ReviewUserFlag(ctx, "", flagID, review)
}

// ReviewUserFlag is ReviewFlag for a flag that must belong to userID; any other
// flag returns ErrFlagNotFound. An empty userID accepts any flag.
func (s *Service) ReviewUserFlag(ctx context.Context, userID string, flagID int64, review Review) (Review, error) {
	if (review.Decision != DecisionCleared && review.Decision != DecisionConfirmed) ||
		utf8.RuneCountInString(review.Note) > maxNoteLength {
		return Review{}, ErrInvalidReview
	}
	return s.repo.SaveReview(ctx, flagID, userID, review)
}

// UserFlags returns up to limit of the user's flags, newest day first.
func (s *Service) UserFlags(ctx context.Context, userID string, limit int) ([]Flag, error) {
	return s.repo.UserFlags(ctx, userID, limit)
}

// DayFlags returns the flags raised on each of the days that has one.
func (s *Service) DayFlags(ctx context.Context, days []UserDay) (map[UserDay][]Flag, error) {
	if len(days) == 0 {
		return map[UserDay][]Flag{}, nil
	}
	return s.repo.DayFlags(ctx, days)
}

// Today returns the current earning day and its summary, or nil before the day's first sync.
func (s *Service) Today(ctx context.Context, userID string) (time.Time, *DaySummary, error) {
	day := s.today()
	steps, err := s.repo.DailySteps(ctx, userID, day)
	if err != nil || steps == nil {
		return day, nil, err
	}
	summary := &DaySummary{DailySteps: *steps}
	award, err := s.awarder.DayAward(ctx, userID, day)
	if err != nil {
		return day, nil, fmt.Errorf("read points: %w", err)
	}
	if award != nil {
		summary.Points = &award.Points
	}
	return day, summary, nil
}

// Hold reports whether points of the user are on hold, and how many.
func (s *Service) Hold(ctx context.Context, userID string) (wallet.Hold, error) {
	return s.awarder.Hold(ctx, userID)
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
			report.ManualSteps != nil && (*report.ManualSteps < 0 || *report.ManualSteps > report.Steps),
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

// AddGPSFlags records GPS rules broken on users' days, for review. Flags already
// raised are left alone, so checking again is safe.
func (s *Service) AddGPSFlags(ctx context.Context, flags []GPSFlag) error {
	if len(flags) == 0 {
		return nil
	}
	return s.repo.AddGPSFlags(ctx, flags)
}

// StepTotals returns the eligible steps of each of the days that has a sync.
func (s *Service) StepTotals(ctx context.Context, days []UserDay) (map[UserDay]DailySteps, error) {
	if len(days) == 0 {
		return map[UserDay]DailySteps{}, nil
	}
	return s.repo.StepTotals(ctx, days)
}

// today returns the current day in Vietnam as midnight UTC, the way pgx reads a DATE.
func (s *Service) today() time.Time {
	year, month, day := s.now().In(s.location).Date()
	return time.Date(year, month, day, 0, 0, 0, 0, time.UTC)
}
