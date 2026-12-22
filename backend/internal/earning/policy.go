// Package earning turns a user's eligible daily steps into point awards.
package earning

import "time"

// Policy converts a day's eligible steps into points. Policies are versioned in
// the earning_policies table, and a day earns under the latest policy effective
// on or before it.
type Policy struct {
	Version       int32
	StepsPerPoint int32
	DailyCap      int32
	EffectiveFrom time.Time
}

// Points rounds down to whole points and applies the daily cap.
// A day without steps earns nothing.
func (p Policy) Points(steps int32) int32 {
	if steps <= 0 {
		return 0
	}
	return min(p.DailyCap, steps/p.StepsPerPoint)
}
