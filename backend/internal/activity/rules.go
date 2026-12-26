package activity

import "time"

// Rule names an abuse check that a step total can break.
type Rule string

const (
	RuleImpossibleVolume Rule = "impossible_volume"
	RuleHighVolume       Rule = "high_volume"
	RuleHighRate         Rule = "high_rate"
	RuleStepJump         Rule = "step_jump"

	// GPS rules come from recorded walks and runs, which users start themselves.
	// They are evidence for review only: they never change steps, and only put points on
	// hold together with a step jump.
	RuleGPSSpeed    Rule = "gps_speed"    // a recording too fast to be on foot
	RuleGPSErrors   Rule = "gps_errors"   // too many of a recording's points were GPS errors
	RuleGPSDistance Rule = "gps_distance" // more recorded distance than the day's steps explain
)

// Limits approved for the pilot on 24 December 2026.
const (
	maxDailySteps     = 100_000 // a higher total is rejected
	flagDailySteps    = 50_000
	flagDayStepRate   = 250 // steps a minute, nonstop since midnight
	flagSyncStepRate  = 200 // steps a minute between two readings from one device
	stepRateTolerance = 5 * time.Minute
)

// rejects reports whether a total that breaks the rule is discarded. Every other
// rule only flags the total for review and leaves its steps alone. earning.Suspicious
// decides which flags put a day's points on hold.
func (r Rule) rejects() bool {
	return r == RuleImpossibleVolume
}

// brokenRules checks a report against the abuse rules. previous is the last report
// from the same device and day, or nil. Steps typed in by hand are left out.
func brokenRules(report Report, previous *Report, location *time.Location) []Rule {
	steps := report.eligibleSteps()
	if steps > maxDailySteps {
		return []Rule{RuleImpossibleVolume}
	}
	var rules []Rule
	if steps > flagDailySteps {
		rules = append(rules, RuleHighVolume)
	}
	year, month, day := report.Day.Date()
	midnight := time.Date(year, month, day, 0, 0, 0, 0, location)
	if fasterThan(flagDayStepRate, steps, report.ObservedAt.Sub(midnight)) {
		rules = append(rules, RuleHighRate)
	}
	if previous != nil && report.ObservedAt.After(previous.ObservedAt) &&
		fasterThan(flagSyncStepRate, steps-previous.eligibleSteps(), report.ObservedAt.Sub(previous.ObservedAt)) {
		rules = append(rules, RuleStepJump)
	}
	return rules
}

// fasterThan allows a few extra minutes, because clocks differ and phones record
// steps in batches.
func fasterThan(perMinute float64, steps int32, elapsed time.Duration) bool {
	return float64(steps) > perMinute*(elapsed+stepRateTolerance).Minutes()
}
