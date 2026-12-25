package voucher

import (
	"errors"
	"time"
)

var ErrNotFound = errors.New("voucher not found")

type Category string

const (
	CategoryCoffee    Category = "coffee"
	CategoryFood      Category = "food"
	CategoryLifestyle Category = "lifestyle"
)

func (c Category) valid() bool {
	return c == CategoryCoffee || c == CategoryFood || c == CategoryLifestyle
}

// Voucher is a campaign that users can currently see.
type Voucher struct {
	ID          string
	Partner     string
	Title       string
	Description string
	Category    Category
	PointsPrice int32
	Terms       string
	ValidDays   int32
	ImageURL    *string
	EndsAt      *time.Time
	Available   bool // at least one code is left
	// UserLimit is how many times one user can redeem the campaign; nil when unlimited.
	UserLimit *int32
	Redeemed  int // times the user reading the voucher has redeemed it
	// RequiredSteps must be walked before redeeming; nil when only points are needed.
	RequiredSteps *int32
	StepsFrom     time.Time // the campaign's first day in Vietnam, from which steps count
	Steps         *int64    // the user's accepted steps since then; nil without RequiredSteps
}

// locked says whether the user still has to walk before redeeming.
func (v Voucher) locked() bool {
	return v.RequiredSteps != nil && (v.Steps == nil || *v.Steps < int64(*v.RequiredSteps))
}

// limitReached says whether the user has no redemptions left. Lowering a limit can
// leave Redeemed above it.
func (v Voucher) limitReached() bool {
	return v.UserLimit != nil && v.Redeemed >= int(*v.UserLimit)
}

// Position marks a place in the catalog, which is sorted by price and then ID.
type Position struct {
	PointsPrice int32
	ID          string
}
