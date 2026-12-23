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
}

// Position marks a place in the catalog, which is sorted by price and then ID.
type Position struct {
	PointsPrice int32
	ID          string
}
