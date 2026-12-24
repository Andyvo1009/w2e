package analytics

import (
	"context"
	"fmt"
	"log"
	"net/http"
	"sync"
	"time"

	authhandler "github.com/Andyvo1009/w2e/backend/internal/auth/handler"
)

// recordTimeout bounds the one write per account and day, so a slow database
// delays a request by at most this long.
const recordTimeout = 2 * time.Second

type Service struct {
	repo     *PostgresRepo
	location *time.Location
	now      func() time.Time

	mu   sync.Mutex
	day  time.Time
	seen map[string]struct{} // accounts recorded today by this process
}

func NewService(repo *PostgresRepo) (*Service, error) {
	location, err := time.LoadLocation("Asia/Ho_Chi_Minh")
	if err != nil {
		return nil, fmt.Errorf("load pilot time zone: %w", err)
	}
	return &Service{repo: repo, location: location, now: time.Now, seen: map[string]struct{}{}}, nil
}

// Today is the current pilot day as midnight UTC, the way dates are stored.
func (s *Service) Today() time.Time {
	year, month, day := s.now().In(s.location).Date()
	return time.Date(year, month, day, 0, 0, 0, 0, time.UTC)
}

// Report returns the funnel for the cohort.
func (s *Service) Report(ctx context.Context, cohort Cohort) (Report, error) {
	return s.repo.report(ctx, cohort, s.Today())
}

// RecordActivity marks the signed-in account active today. Mount it after the
// session check. Each process writes once per account and day; a failed write is
// logged and retried on the account's next request, and never fails the request.
func (s *Service) RecordActivity(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if user, ok := authhandler.UserFromContext(r.Context()); ok {
			s.record(r.Context(), user.ID)
		}
		next.ServeHTTP(w, r)
	})
}

func (s *Service) record(ctx context.Context, userID string) {
	today := s.Today()
	s.mu.Lock()
	if !today.Equal(s.day) {
		s.day, s.seen = today, map[string]struct{}{}
	}
	_, done := s.seen[userID]
	s.mu.Unlock()
	if done {
		return
	}

	ctx, cancel := context.WithTimeout(context.WithoutCancel(ctx), recordTimeout)
	defer cancel()
	if err := s.repo.recordActiveDay(ctx, userID, today); err != nil {
		log.Printf("record active day: %v", err)
		return
	}
	s.mu.Lock()
	if today.Equal(s.day) {
		s.seen[userID] = struct{}{}
	}
	s.mu.Unlock()
}
