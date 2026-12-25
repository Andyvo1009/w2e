package recording

import (
	"context"
	"fmt"
	"log"
	"math"
	"time"
	"uuid"
)

const (
	// RouteRetention is how long a route and its points are kept after the
	// recording ends. Approved for the pilot on 24 December 2026.
	RouteRetention = 90 * 24 * time.Hour
	MaxPoints      = 10_000
	maxDuration    = 24 * time.Hour
	// maxUploadDelay bounds how late a recording can be uploaded, so an old
	// route is not stored only to be deleted soon after.
	maxUploadDelay = 30 * 24 * time.Hour
	// clockSkew allows for device clocks that run a little fast or slow.
	clockSkew = 5 * time.Minute
	// maxSegments bounds how many times one recording can be paused and resumed.
	maxSegments = 1_000
	purgeBatch  = 500
	// consentVersion 1 describes storing routes and times for backup, use on another
	// phone and checking activity, with routes deleted after RouteRetention.
	consentVersion = 1
)

type Service struct {
	repo  *PostgresRepo
	flags FlagRecorder // nil turns the GPS review off
	now   func() time.Time
}

func NewService(repo *PostgresRepo, flags FlagRecorder) *Service {
	return &Service{repo: repo, flags: flags, now: time.Now}
}

// Save validates, cleans and stores a finished recording. Uploading the same ID
// again returns the stored summary unchanged, so a retry is safe. It returns
// ErrConsentRequired unless the user agreed to the current consent version.
func (s *Service) Save(ctx context.Context, userID string, upload Upload) (Summary, error) {
	if err := s.validate(upload); err != nil {
		return Summary{}, err
	}
	return s.repo.save(ctx, userID, upload, process(upload.Points), upload.EndedAt.Add(RouteRetention))
}

func (s *Service) Consent(ctx context.Context, userID string) (Consent, error) {
	return s.repo.consent(ctx, userID)
}

// UpdateConsent saves the user's choice. Withdrawing keeps the stored recordings
// until the user deletes them.
func (s *Service) UpdateConsent(ctx context.Context, userID string, granted bool, version *int) (Consent, error) {
	if granted && (version == nil || *version != consentVersion) {
		return Consent{}, ErrInvalidConsentVersion
	}
	return s.repo.updateConsent(ctx, userID, granted, consentVersion)
}

func (s *Service) Recording(ctx context.Context, userID, id string) (Recording, error) {
	return s.repo.recording(ctx, userID, id)
}

// Recordings returns a page of the user's recordings, newest first. Pass nil as
// before for the first page and the returned next for the one after; next is nil
// on the last page.
func (s *Service) Recordings(ctx context.Context, userID string, before *Position, limit int) (page []Summary, next *Position, err error) {
	page, err = s.repo.summaries(ctx, userID, before, limit+1)
	if err != nil {
		return nil, nil, err
	}
	if len(page) > limit {
		page = page[:limit]
		last := page[limit-1]
		next = &Position{StartedAt: last.StartedAt, ID: last.ID}
	}
	return page, next, nil
}

// Delete removes the user's recording with its route and points.
func (s *Service) Delete(ctx context.Context, userID, id string) error {
	return s.repo.remove(ctx, userID, id)
}

// Purge deletes every route whose retention has ended and returns how many it cleared.
func (s *Service) Purge(ctx context.Context) (int, error) {
	total := 0
	for {
		cleared, err := s.repo.purge(ctx, s.now(), purgeBatch)
		total += cleared
		if err != nil || cleared < purgeBatch {
			return total, err
		}
	}
}

// MaintainEvery runs Purge and Review now and then at each interval until ctx ends.
func (s *Service) MaintainEvery(ctx context.Context, interval time.Duration) {
	ticker := time.NewTicker(interval)
	defer ticker.Stop()
	for {
		if cleared, err := s.Purge(ctx); err != nil && ctx.Err() == nil {
			log.Printf("purge expired routes: %v", err)
		} else if cleared > 0 {
			log.Printf("purged %d expired routes", cleared)
		}
		if err := s.Review(ctx); err != nil && ctx.Err() == nil {
			log.Printf("review gps signals: %v", err)
		}
		select {
		case <-ctx.Done():
			return
		case <-ticker.C:
		}
	}
}

func (s *Service) validate(u Upload) error {
	now := s.now()
	invalid := func(reason string) error { return fmt.Errorf("%w: %s", ErrInvalid, reason) }
	if _, err := uuid.Parse(u.ID); err != nil {
		return invalid("id")
	}
	if u.Kind != KindWalk && u.Kind != KindRun {
		return invalid("kind")
	}
	if !u.EndedAt.After(u.StartedAt) || u.EndedAt.Sub(u.StartedAt) > maxDuration ||
		u.EndedAt.After(now.Add(clockSkew)) || u.EndedAt.Before(now.Add(-maxUploadDelay)) {
		return invalid("times")
	}
	if u.ActiveSeconds != nil && (*u.ActiveSeconds < 0 || float64(*u.ActiveSeconds) > u.EndedAt.Sub(u.StartedAt).Seconds()) {
		return invalid("active seconds")
	}
	if len(u.Points) > MaxPoints {
		return invalid("too many points")
	}
	for _, p := range u.Points {
		if !finite(p.Latitude) || math.Abs(p.Latitude) > 90 || !finite(p.Longitude) || math.Abs(p.Longitude) > 180 ||
			!finite(p.AccuracyMeters) || p.AccuracyMeters <= 0 || p.AccuracyMeters > 10_000 ||
			p.Segment < 1 || p.Segment > maxSegments ||
			p.RecordedAt.Before(u.StartedAt.Add(-time.Minute)) || p.RecordedAt.After(u.EndedAt.Add(time.Minute)) ||
			(p.AltitudeMeters != nil && (!finite(*p.AltitudeMeters) || math.Abs(*p.AltitudeMeters) > 10_000)) ||
			(p.SpeedMPS != nil && (!finite(*p.SpeedMPS) || *p.SpeedMPS < 0 || *p.SpeedMPS > 100)) {
			return invalid("point")
		}
	}
	return nil
}

func finite(value float64) bool {
	return !math.IsNaN(value) && !math.IsInf(value, 0)
}
