package voucher

import (
	"context"
	"errors"
	"time"
)

var ErrRedemptionNotFound = errors.New("redemption not found")

// OwnedRedemption is a redemption as its owner sees it, with the voucher it was for.
// The voucher details stay readable after its campaign ends.
type OwnedRedemption struct {
	Redemption
	Partner  string
	Title    string
	Category Category
	Terms    string
	ImageURL *string
	Expired  bool
}

// RedemptionPosition marks a place in a user's redemptions, which are sorted
// newest first.
type RedemptionPosition struct {
	RedeemedAt time.Time
	ID         string
}

// Redemptions returns a page of the user's redemptions, newest first. Pass nil as
// before for the first page and the returned next for the one after it; next is
// nil on the last page.
func (s *Service) Redemptions(ctx context.Context, userID string, before *RedemptionPosition, limit int) (page []OwnedRedemption, next *RedemptionPosition, err error) {
	// Read one extra redemption to learn whether another page follows.
	page, err = s.repo.ownedRedemptions(ctx, userID, before, limit+1)
	if err != nil {
		return nil, nil, err
	}
	if len(page) > limit {
		page = page[:limit]
		last := page[limit-1]
		next = &RedemptionPosition{RedeemedAt: last.RedeemedAt, ID: last.ID}
	}
	return page, next, nil
}

// Redemption returns ErrRedemptionNotFound unless the user owns the redemption.
func (s *Service) Redemption(ctx context.Context, userID, id string) (OwnedRedemption, error) {
	return s.repo.ownedRedemption(ctx, userID, id)
}
