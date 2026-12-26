// Package recording stores walks and runs that users record with GPS. It cleans
// each route, summarizes it and deletes the route after the retention period.
// Recordings never affect step earning.
package recording

import (
	"encoding/json"
	"errors"
	"time"
)

var (
	ErrNotFound   = errors.New("recording not found")
	ErrInvalid    = errors.New("invalid recording")
	ErrIDConflict = errors.New("recording id belongs to another account")
	// ErrConsentRequired means the user has not agreed to upload recordings.
	ErrConsentRequired       = errors.New("recording consent required")
	ErrInvalidConsentVersion = errors.New("invalid recording consent version")
)

// Consent is the user's choice about uploading recordings: not_set, granted, denied
// or revoked. PolicyVersion says which description of the upload they agreed to.
type Consent struct {
	Status        string     `json:"status"`
	PolicyVersion *int       `json:"policy_version"`
	UpdatedAt     *time.Time `json:"updated_at"`
}

// Kind is a label for people to read. The average speed decides it, so it never
// loosens a review limit.
type Kind string

const (
	KindWalk Kind = "walk"
	KindRun  Kind = "run"
)

// The app labels recordings by the same rule: see kindOf in
// apps/src/features/recording/format.ts.
const (
	runSpeed      = 2.0   // meters a second, about 7 km/h, where most people start to run
	minKindMeters = 100.0 // a shorter distance is mostly GPS error
)

func kindOf(meters float64, activeSeconds int) Kind {
	if meters >= minKindMeters && meters > runSpeed*float64(activeSeconds) {
		return KindRun
	}
	return KindWalk
}

// Quality says how well the kept points describe the route.
type Quality string

const (
	QualityGood Quality = "good"
	QualityFair Quality = "fair"
	QualityPoor Quality = "poor"
	QualityNone Quality = "none" // no move between usable points: no route or distance
)

// Point is one location fix from the device.
type Point struct {
	RecordedAt     time.Time
	Latitude       float64
	Longitude      float64
	AccuracyMeters float64  // horizontal, as the device reports it
	AltitudeMeters *float64 // nil when unknown
	SpeedMPS       *float64 // nil when unknown
	// Segment numbers the stretches between pauses, from 1. Points in different
	// segments are never joined.
	Segment int
}

// Upload is a finished recording as the app sends it.
type Upload struct {
	ID        string
	StartedAt time.Time
	EndedAt   time.Time
	// ActiveSeconds is the app's timer, pauses left out. Nil means from each
	// segment's first point to its last.
	ActiveSeconds *int
	Points        []Point
}

// Summary is what remains of a recording after its route is deleted.
type Summary struct {
	ID             string
	Kind           Kind
	StartedAt      time.Time
	EndedAt        time.Time
	ActiveSeconds  int32
	MovingSeconds  int32
	DistanceMeters int32
	Quality        Quality
	PointsReceived int32
	PointsKept     int32
	PointsRejected int32 // dropped as GPS errors; for review, never sent to the app
	// The stretches faster than anyone can run, which the distance leaves out; for
	// review, never sent to the app.
	RideMeters     int32
	RideSeconds    int32
	RouteExpiresAt time.Time
	RouteDeleted   bool // the retention period passed and the route and points are gone
}

// Recording is a summary with its route as a GeoJSON MultiLineString, one line
// per part, which is nil when there is no route.
type Recording struct {
	Summary
	Route json.RawMessage
}

// Position marks a place in a user's recordings, which are sorted newest first.
type Position struct {
	StartedAt time.Time
	ID        string
}
