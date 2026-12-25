package voucher

import (
	"context"

	"github.com/Andyvo1009/w2e/backend/internal/wallet"
	"github.com/jackc/pgx/v5"
)

// Ledger takes the points for a redemption inside the transaction that assigns its code.
type Ledger interface {
	LockTx(ctx context.Context, tx pgx.Tx, userID string) (int32, error)
	PostTx(ctx context.Context, tx pgx.Tx, userID string, entry wallet.Entry) (wallet.Posted, error)
}

type Service struct {
	repo   *PostgresRepo
	ledger Ledger
}

func NewService(repo *PostgresRepo, ledger Ledger) *Service {
	return &Service{repo: repo, ledger: ledger}
}

// List returns a page of visible vouchers as userID sees them. Pass nil as
// after for the first page and the returned next for the one after it; next is nil on
// the last page.
func (s *Service) List(ctx context.Context, userID string, category Category, after *Position, limit int) (page []Voucher, next *Position, err error) {
	// Read one extra voucher to learn whether another page follows.
	page, err = s.repo.List(ctx, userID, category, after, limit+1)
	if err != nil {
		return nil, nil, err
	}
	if len(page) > limit {
		page = page[:limit]
		last := page[limit-1]
		next = &Position{PointsPrice: last.PointsPrice, ID: last.ID}
	}
	return page, next, nil
}

// Get returns ErrNotFound for vouchers that users cannot see at the moment.
func (s *Service) Get(ctx context.Context, userID, id string) (Voucher, error) {
	return s.repo.Get(ctx, userID, id)
}
