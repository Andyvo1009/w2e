package voucher

import (
	"context"
	"errors"
	"fmt"
	"time"

	"github.com/Andyvo1009/w2e/backend/internal/wallet"
)

var (
	ErrInsufficientPoints = errors.New("not enough points")
	ErrSoldOut            = errors.New("no voucher codes left")
	// ErrLimitReached means the user has no redemptions of this voucher left.
	ErrLimitReached = errors.New("redemption limit reached")
	// ErrStepsRequired means the user has not walked enough yet to unlock the voucher.
	ErrStepsRequired = errors.New("more steps required")
	// ErrPriceChanged means the voucher no longer costs what the user agreed to.
	ErrPriceChanged = errors.New("voucher price changed")
	// ErrIdempotencyConflict means the key was already used for a different redemption.
	ErrIdempotencyConflict = errors.New("idempotency key reused for a different redemption")
)

// RedeemRequest asks for one code. PointsPrice is the price the user saw. Sending
// the same IdempotencyKey again returns the original redemption.
type RedeemRequest struct {
	VoucherID      string
	PointsPrice    int32
	IdempotencyKey string
}

// Redemption is a code assigned to a user.
type Redemption struct {
	ID          string
	VoucherID   string
	Code        string
	PointsPrice int32
	RedeemedAt  time.Time
	ExpiresAt   time.Time
}

// Redeem assigns a code, debits the wallet and records the redemption in one
// transaction. A failed redemption leaves nothing behind, so the same key can be
// tried again. The code is only returned after the transaction commits.
//
// Locks are always taken in the same order: wallet, campaign, code. Holding the
// wallet first makes a concurrent retry wait for the original and then find it,
// even when the original took the last code. It also makes one user's redemptions run
// one after the other, so together they cannot exceed the limit per user.
func (s *Service) Redeem(ctx context.Context, userID string, request RedeemRequest) (Redemption, error) {
	tx, err := s.repo.Begin(ctx)
	if err != nil {
		return Redemption{}, err
	}
	defer func() { _ = tx.Rollback(ctx) }()

	balance, err := s.ledger.LockTx(ctx, tx, userID)
	if err != nil {
		return Redemption{}, fmt.Errorf("lock wallet: %w", err)
	}
	existing, found, err := s.repo.redemption(ctx, tx, userID, request.IdempotencyKey)
	if err != nil {
		return Redemption{}, fmt.Errorf("find redemption: %w", err)
	}
	if found {
		if existing.VoucherID != request.VoucherID || existing.PointsPrice != request.PointsPrice {
			return Redemption{}, ErrIdempotencyConflict
		}
		return existing, nil
	}

	voucher, err := s.repo.lockVisible(ctx, tx, userID, request.VoucherID)
	if err != nil {
		return Redemption{}, err
	}
	if voucher.limitReached() {
		return Redemption{}, ErrLimitReached
	}
	if voucher.PointsPrice != request.PointsPrice {
		return Redemption{}, ErrPriceChanged
	}
	if voucher.locked() {
		return Redemption{}, ErrStepsRequired
	}
	if balance < voucher.PointsPrice {
		return Redemption{}, ErrInsufficientPoints
	}
	redemption, err := s.repo.assignCode(ctx, tx, userID, voucher, request.IdempotencyKey)
	if err != nil {
		return Redemption{}, err
	}
	posted, err := s.ledger.PostTx(ctx, tx, userID, wallet.Entry{
		Kind:           wallet.KindDebit,
		Amount:         -voucher.PointsPrice,
		Reason:         wallet.ReasonRedemption,
		Reference:      redemption.ID,
		IdempotencyKey: "redemption:" + request.IdempotencyKey,
	})
	if err != nil {
		return Redemption{}, fmt.Errorf("debit points: %w", err)
	}
	if posted.Replayed {
		return Redemption{}, errors.New("points were already debited for a missing redemption")
	}
	if err := tx.Commit(ctx); err != nil {
		return Redemption{}, fmt.Errorf("commit redemption: %w", err)
	}
	return redemption, nil
}
