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
)

type Kind string

const (
	KindWalk Kind = "walk"
	KindRun  Kind = "run"
)

// Quality says how well the kept points describe the route.
type Quality string

const (
	QualityGood Quality = "good"
	QualityFair Quality = "fair"
	QualityPoor Quality = "poor"
	QualityNone Quality = "none" // fewer than two usable points: no route or distance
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
	Kind      Kind
	StartedAt time.Time
	EndedAt   time.Time
	Points    []Point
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
	RouteExpiresAt time.Time
	RouteDeleted   bool // the retention period passed and the route and points are gone
}

// Recording is a summary with its route as a GeoJSON MultiLineString, one line
// per segment, which is nil when there is no route.
type Recording struct {
	Summary
	Route json.RawMessage
}

// Position marks a place in a user's recordings, which are sorted newest first.
type Position struct {
	StartedAt time.Time
	ID        string
}
