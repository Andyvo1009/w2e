package earning

import "time"

// DayTotal is a user's eligible steps for one earning day, as midnight UTC.
type DayTotal struct {
	Day   time.Time
	Steps int32
}

// Award is the points recorded for one earning day and the steps that earned them.
type Award struct {
	Day           time.Time
	EligibleSteps int32
	Points        int32
	PolicyVersion int32
}
