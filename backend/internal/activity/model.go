package activity

import "time"

// Report is one device's step total for a day.
type Report struct {
	Day        time.Time
	Steps      int32
	ObservedAt time.Time
}

// DailySteps is a day's step total after reconciling every device.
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
