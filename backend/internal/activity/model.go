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
