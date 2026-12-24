// Package analytics records which days each account uses the app and reports
// aggregate pilot metrics. It never stores or reports health or location data.
package analytics

import "time"

// Cohort selects customers by sign-up day in the pilot time zone, inclusive.
// A nil bound is open.
type Cohort struct {
	From, To *time.Time
}

// Report aggregates the pilot funnel for one cohort of customers. Operators are
// left out.
type Report struct {
	Signups int
	// Consented have granted health data sharing and not revoked it.
	Consented int
	// Synced have uploaded steps at least once.
	Synced int
	// A customer counts toward D1 or D7 once that day has ended in the pilot time
	// zone, and is retained if they used the app on it.
	D1Eligible, D1Retained int
	D7Eligible, D7Retained int
	// AwardDays and AcceptedSteps cover every day the cohort earned on.
	AwardDays     int64
	AcceptedSteps int64
	Earners       int // earned at least one point
	Redeemers     int // redeemed at least one voucher
	Redemptions   int64
	PointsAwarded int64
	PointsSpent   int64
	// RewardCostVND sums the cost of redeemed codes whose campaign has one;
	// UncostedRedemptions counts the rest.
	RewardCostVND       int64
	UncostedRedemptions int64
}
