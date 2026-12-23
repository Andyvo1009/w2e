package activity

import "time"

// Report is one device's step total for a day. ManualSteps is the part of Steps that
// the source marked as typed in by hand, or nil when the source did not say.
type Report struct {
	Day         time.Time
	Steps       int32
	ManualSteps *int32
	ObservedAt  time.Time
}

// eligibleSteps leaves out the steps known to be typed in by hand.
func (r Report) eligibleSteps() int32 {
	if r.ManualSteps == nil {
		return r.Steps
	}
	return r.Steps - *r.ManualSteps
}

// RejectReason tells the app why a day was not saved.
type RejectReason string

const (
	// ReasonOtherAccount means another account already synced this device's day.
	ReasonOtherAccount RejectReason = "counted_for_other_account"
	// ReasonImpossibleVolume means the total is over the daily limit.
	ReasonImpossibleVolume = RejectReason(RuleImpossibleVolume)
)

// Rejection is a reported day that was not saved. The other days still count.
type Rejection struct {
	Day    time.Time
	Reason RejectReason
}

// SyncResult holds the current totals of the reported days and the days not saved.
// A rejected day also has a total when an earlier report for it was accepted.
type SyncResult struct {
	Days     []DaySummary
	Rejected []Rejection
}

// DailySteps is a day's eligible step total after reconciling every device.
type DailySteps struct {
	Day      time.Time
	Steps    int32
	SyncedAt time.Time
}

// DaySummary is a day's reconciled steps and the points awarded for them.
// Points is nil when the day has no award yet.
type DaySummary struct {
	DailySteps
	Points *int32
}
