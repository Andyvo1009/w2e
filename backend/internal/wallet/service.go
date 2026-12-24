package wallet

import (
	"context"
	"math"

	"github.com/jackc/pgx/v5"
)

type Service struct {
	repo *PostgresRepo
}

func NewService(repo *PostgresRepo) *Service {
	return &Service{repo: repo}
}

// Post records entry in its own transaction.
func (s *Service) Post(ctx context.Context, userID string, entry Entry) (Posted, error) {
	if err := entry.validate(); err != nil {
		return Posted{}, err
	}
	tx, err := s.repo.Begin(ctx)
	if err != nil {
		return Posted{}, err
	}
	defer func() { _ = tx.Rollback(ctx) }()

	posted, err := s.repo.Post(ctx, tx, userID, entry)
	if err != nil {
		return Posted{}, err
	}
	return posted, tx.Commit(ctx)
}

// PostTx records entry inside the caller's transaction, so the entry commits or
// rolls back with the caller's own writes.
func (s *Service) PostTx(ctx context.Context, tx pgx.Tx, userID string, entry Entry) (Posted, error) {
	if err := entry.validate(); err != nil {
		return Posted{}, err
	}
	return s.repo.Post(ctx, tx, userID, entry)
}

// LockTx locks the user's wallet until the caller's transaction ends and returns
// its balance. Other posts for the user wait, so the balance stays valid.
func (s *Service) LockTx(ctx context.Context, tx pgx.Tx, userID string) (int32, error) {
	return s.repo.lock(ctx, tx, userID)
}

// CreditUpToTx credits, inside the caller's transaction, whatever is missing for
// reason and reference to reach total. Calling it again with the same or a lower
// total posts nothing; a higher total posts only the difference.
func (s *Service) CreditUpToTx(ctx context.Context, tx pgx.Tx, userID string, reason Reason, reference string, total int32) (Posted, bool, error) {
	if !reason.valid() || reference == "" || total < 0 {
		return Posted{}, false, ErrInvalidEntry
	}
	return s.repo.CreditUpTo(ctx, tx, userID, reason, reference, total)
}

// Credited returns the user's net points for reason across the whole ledger.
func (s *Service) Credited(ctx context.Context, userID string, reason Reason) (int64, error) {
	return s.repo.Credited(ctx, userID, reason)
}

func (s *Service) Balance(ctx context.Context, userID string) (int32, error) {
	return s.repo.Balance(ctx, userID)
}

// Transactions returns a page of the user's history, newest first. Pass 0 as
// before for the first page and the returned next for the one after it; next is
// 0 on the last page.
func (s *Service) Transactions(ctx context.Context, userID string, before int64, limit int) (page []Transaction, next int64, err error) {
	if before == 0 {
		before = math.MaxInt64
	}
	// Read one extra entry to learn whether another page follows.
	page, err = s.repo.Transactions(ctx, userID, before, limit+1)
	if err != nil {
		return nil, 0, err
	}
	if len(page) > limit {
		page = page[:limit]
		next = page[limit-1].ID
	}
	return page, next, nil
}
