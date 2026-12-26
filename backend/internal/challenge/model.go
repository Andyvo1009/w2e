// Package challenge holds the personal step challenges that operators set up and every
// user takes part in.
package challenge

import (
	"errors"
	"time"
)

const (
	maxTitleLength = 100
	maxDays        = 31
	maxTargetSteps = maxDays * 100_000 // the most steps a day can count
	maxReward      = 1_000_000
)

var (
	ErrNotFound = errors.New("challenge not found")
	// ErrStarted means the change is not allowed once a challenge has started.
	ErrStarted = errors.New("challenge already started")
	// ErrFirstDayPassed means a challenge would be turned on after its first day.
	ErrFirstDayPassed = errors.New("first day of the challenge has passed")
	// ErrOverlap means another challenge that is on covers one of the days.
	ErrOverlap = errors.New("challenge overlaps another one")
)

// Field names an input that operators can fill in.
type Field string

const (
	FieldTitle       Field = "title"
	FieldFirstDay    Field = "first_day"
	FieldLastDay     Field = "last_day"
	FieldTargetSteps Field = "target_steps"
	FieldReward      Field = "reward_points"
)

// InvalidFieldsError lists the inputs that were not accepted. Nothing was saved.
type InvalidFieldsError []Field

func (e InvalidFieldsError) Error() string { return "invalid challenge fields" }

// Details are the parts of a challenge that operators can edit. Days are midnight UTC,
// the way pgx reads a DATE.
type Details struct {
	Title       string
	FirstDay    time.Time
	LastDay     time.Time // counts too
	TargetSteps int32
	Reward      *int32 // nil is a challenge just for fun
}

// sameRules reports whether everything but the title is equal.
func (d Details) sameRules(other Details) bool {
	sameReward := d.Reward == other.Reward || (d.Reward != nil && other.Reward != nil && *d.Reward == *other.Reward)
	return d.FirstDay.Equal(other.FirstDay) && d.LastDay.Equal(other.LastDay) && d.TargetSteps == other.TargetSteps && sameReward
}

// Challenge is a challenge as operators see it, whether or not users can.
type Challenge struct {
	ID string
	Details
	Active bool
	// Stopped means it was turned off after it started, which is final.
	Stopped  bool
	Rewarded int // users who reached the target for a reward
}

// Status says where a challenge stands on a day.
type Status string

const (
	StatusOff      Status = "off"
	StatusStopped  Status = "stopped"
	StatusUpcoming Status = "upcoming"
	StatusActive   Status = "active"
	StatusFinished Status = "finished"
)

func (c Challenge) status(today time.Time) Status {
	switch {
	case c.Stopped:
		return StatusStopped
	case !c.Active:
		return StatusOff
	case c.FirstDay.After(today):
		return StatusUpcoming
	case c.LastDay.Before(today):
		return StatusFinished
	default:
		return StatusActive
	}
}

// Started reports whether users have seen the challenge begin, so its rules are fixed.
// One that was never on during its days is still a draft.
func (s Status) Started() bool {
	return s == StatusStopped || s == StatusActive || s == StatusFinished
}

// Listed is a challenge with its status today.
type Listed struct {
	Challenge
	Status Status
}

// Progress is a challenge with one user's accepted steps over its days.
type Progress struct {
	Listed
	Steps int64
	// Reached stays true for a user who reached the target, also when a later correction
	// lowers their steps. Steps of a rejected day do not count.
	Reached bool
	// Credited means the reward is in the wallet. It can be on hold instead.
	Credited bool
}

// Reward is what a user gets for reaching a challenge's target.
type Reward struct {
	ChallengeID string
	Points      int32
}

// Uncredited are the points of rewards that are not in the wallet.
type Uncredited struct {
	Payable  int64 // due, so only a suspended account has any
	OnHold   int64 // depend on a day that is on hold
	Rejected int64 // depended on a day that was recently rejected
}
