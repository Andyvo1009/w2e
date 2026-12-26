package wallet

import (
	"errors"
	"time"
)

type Kind string

const (
	KindCredit     Kind = "credit"
	KindDebit      Kind = "debit"
	KindAdjustment Kind = "adjustment"
)

// Reason is the machine-readable cause of a ledger entry.
type Reason string

const (
	ReasonDailyAward Reason = "daily_award"
	ReasonRedemption Reason = "redemption"
	ReasonAdjustment Reason = "adjustment"
	ReasonChallenge  Reason = "challenge" // the reference is the challenge
)

const maxKeyLength = 200

var (
	ErrInvalidEntry        = errors.New("invalid ledger entry")
	ErrInsufficientBalance = errors.New("insufficient balance")
	// ErrIdempotencyConflict means the key was already used for a different entry.
	ErrIdempotencyConflict = errors.New("idempotency key reused for a different entry")
)

// Entry is a change to post to a user's wallet. Credits are positive, debits
// negative and adjustments either. Posting the same IdempotencyKey again
// returns the original entry instead of changing the balance twice.
type Entry struct {
	Kind           Kind
	Amount         int32
	Reason         Reason
	Reference      string
	IdempotencyKey string
}

// Posted is a stored ledger entry. Replayed is true when the entry already
// existed and this call did not change the balance.
type Posted struct {
	ID           int64
	Amount       int32
	BalanceAfter int32
	CreatedAt    time.Time
	Replayed     bool
}

// Transaction is one ledger entry in a user's history.
type Transaction struct {
	ID           int64
	Kind         Kind
	Amount       int32
	BalanceAfter int32
	Reason       Reason
	Reference    string
	CreatedAt    time.Time
}

// Hold is the customer's view of awarded points that did not reach the wallet. It leaves
// out why, when and by whom.
type Hold struct {
	// Active means that points are on hold, or that new points are.
	Active bool
	Points int64 // on hold now
	// Rejected are points that a review decided not to add, for a few days after it.
	Rejected int64
}

func (e Entry) validate() error {
	switch {
	case e.Amount == 0,
		e.Kind == KindCredit && e.Amount < 0,
		e.Kind == KindDebit && e.Amount > 0,
		e.Kind != KindCredit && e.Kind != KindDebit && e.Kind != KindAdjustment,
		!e.Reason.valid(),
		e.IdempotencyKey == "", len(e.IdempotencyKey) > maxKeyLength:
		return ErrInvalidEntry
	}
	return nil
}

func (r Reason) valid() bool {
	return r == ReasonDailyAward || r == ReasonRedemption || r == ReasonAdjustment || r == ReasonChallenge
}
