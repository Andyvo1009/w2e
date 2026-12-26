package recording

import (
	"context"
	"time"

	"github.com/Andyvo1009/w2e/backend/internal/activity"
)

// GPS signals for fraud review, approved for the pilot on 25 December 2026 (#29).
// They raise flags for operators to review and never change steps. The speed and distance
// flags put points on hold only together with a step jump; see earning.Suspicious.
const (
	// Average moving speed, distance over moving time, so one GPS spike does not
	// count. Faster than almost anyone on foot, slower than a motorbike.
	MaxWalkSpeed = 3.0 // meters a second, about 11 km/h
	MaxRunSpeed  = 6.0 // meters a second, about 22 km/h
	// The share of a recording's points dropped as GPS errors. Route quality is
	// poor from the same share.
	MaxRejectedShare = 0.3
	// A day's recorded distance over its steps. A running stride reaches about
	// 1.5 m, so more is distance covered without steps.
	MaxMetersPerStep = 1.5
)

// Engineering limits, so that a very short recording does not raise a flag on
// noise alone.
const (
	minSpeedMoving = 60 * time.Second // moving time before speed is judged
	minRideSeconds = 30               // seconds of riding before it is judged
	minErrorPoints = 20               // points before the share of errors is judged
	minDayDistance = 500              // meters recorded on a day before it is judged
	// reviewWindow is how far back the hourly review looks, by upload time for a
	// recording and by calendar day for a day's distance.
	reviewWindow = 7 * 24 * time.Hour
	// reviewLimit bounds one review; the pilot uploads far fewer recordings a week.
	reviewLimit = 10_000
)

// vietnam is the pilot's time zone. It has no daylight saving time.
var vietnam = time.FixedZone("ICT", 7*60*60)

// Day is the calendar day in Vietnam when t happened, as midnight UTC.
func Day(t time.Time) time.Time {
	year, month, day := t.In(vietnam).Date()
	return time.Date(year, month, day, 0, 0, 0, 0, time.UTC)
}

// dayEnd is the instant the day ends in Vietnam.
func dayEnd(day time.Time) time.Time {
	return time.Date(day.Year(), day.Month(), day.Day()+1, 0, 0, 0, 0, vietnam)
}

// Signals are what the GPS review measures on one recording. A nil value was not
// judged because the recording is too short.
type Signals struct {
	// Speed is the average moving speed in meters a second, or the average speed of the
	// stretches ridden faster than anyone can run when there are any.
	Speed         *float64
	TooFast       bool
	RejectedShare *float64 // share of points dropped as GPS errors
	TooManyErrors bool
}

// RecordingSignals measures a recording against the GPS review limits.
func RecordingSignals(s Summary) Signals {
	var signals Signals
	if time.Duration(s.MovingSeconds)*time.Second >= minSpeedMoving {
		speed := float64(s.DistanceMeters) / float64(s.MovingSeconds)
		limit := MaxWalkSpeed
		if s.Kind == KindRun {
			limit = MaxRunSpeed
		}
		signals.Speed, signals.TooFast = &speed, speed > limit
	}
	// The distance leaves out rides, so the average moving speed does not show them.
	if s.RideSeconds >= minRideSeconds {
		speed := float64(s.RideMeters) / float64(s.RideSeconds)
		signals.Speed, signals.TooFast = &speed, true
	}
	if s.PointsReceived >= minErrorPoints {
		share := float64(s.PointsRejected) / float64(s.PointsReceived)
		signals.RejectedShare, signals.TooManyErrors = &share, share > MaxRejectedShare
	}
	return signals
}

// DaySignal measures a day's recorded distance against its steps. It is not
// judged, and ok is false, below minDayDistance or without steps: a day with no
// steps claims nothing to doubt.
func DaySignal(distanceMeters int64, steps int32) (metersPerStep float64, tooFar, ok bool) {
	if distanceMeters < minDayDistance || steps <= 0 {
		return 0, false, false
	}
	metersPerStep = float64(distanceMeters) / float64(steps)
	return metersPerStep, metersPerStep > MaxMetersPerStep, true
}

// FlagRecorder records GPS flags and reads the step totals they are judged
// against. The activity service implements it.
type FlagRecorder interface {
	AddGPSFlags(ctx context.Context, flags []activity.GPSFlag) error
	StepTotals(ctx context.Context, days []activity.UserDay) (map[activity.UserDay]activity.DailySteps, error)
}

// Review flags recordings uploaded within reviewWindow that broke a limit, and
// days within it whose recorded distance is too long for their steps. A day is
// judged only once it is over and the phone has synced its steps since, so
// steps still to come cannot raise a flag. Flags already raised stay as they are.
func (s *Service) Review(ctx context.Context) error {
	if s.flags == nil {
		return nil
	}
	now := s.now()
	recent, err := s.repo.recent(ctx, now.Add(-reviewWindow), reviewLimit)
	if err != nil {
		return err
	}
	var flags []activity.GPSFlag
	for _, r := range recent {
		signals := RecordingSignals(r.Summary)
		day, id := Day(r.StartedAt), r.ID
		if signals.TooFast {
			flags = append(flags, activity.GPSFlag{UserID: r.UserID, Day: day, Rule: activity.RuleGPSSpeed, RecordingID: &id, Measured: *signals.Speed})
		}
		if signals.TooManyErrors {
			flags = append(flags, activity.GPSFlag{UserID: r.UserID, Day: day, Rule: activity.RuleGPSErrors, RecordingID: &id, Measured: *signals.RejectedShare})
		}
	}

	today := Day(now)
	from := time.Date(today.Year(), today.Month(), today.Day(), 0, 0, 0, 0, vietnam).Add(-reviewWindow)
	to := time.Date(today.Year(), today.Month(), today.Day(), 0, 0, 0, 0, vietnam)
	days, err := s.repo.dayDistances(ctx, from, to, reviewLimit)
	if err != nil {
		return err
	}
	keys := make([]activity.UserDay, len(days))
	for i, d := range days {
		keys[i] = d.UserDay
	}
	totals, err := s.flags.StepTotals(ctx, keys)
	if err != nil {
		return err
	}
	for _, d := range days {
		total, synced := totals[d.UserDay]
		if !synced || total.SyncedAt.Before(dayEnd(d.Day)) {
			continue
		}
		if perStep, tooFar, ok := DaySignal(d.DistanceMeters, total.Steps); ok && tooFar {
			flags = append(flags, activity.GPSFlag{UserID: d.UserID, Day: d.Day, Rule: activity.RuleGPSDistance, Measured: perStep})
		}
	}
	return s.flags.AddGPSFlags(ctx, flags)
}

// userRecording is a recording with its owner, for the review.
type userRecording struct {
	Summary
	UserID string
}

// dayDistance is the distance a user recorded on a day.
type dayDistance struct {
	activity.UserDay
	DistanceMeters int64
}
