package voucher

import "context"

type Service struct {
	repo *PostgresRepo
}

func NewService(repo *PostgresRepo) *Service {
	return &Service{repo: repo}
}

// List returns a page of visible vouchers. Pass nil as after for the first page
// and the returned next for the one after it; next is nil on the last page.
func (s *Service) List(ctx context.Context, category Category, after *Position, limit int) (page []Voucher, next *Position, err error) {
	// Read one extra voucher to learn whether another page follows.
	page, err = s.repo.List(ctx, category, after, limit+1)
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
func (s *Service) Get(ctx context.Context, id string) (Voucher, error) {
	return s.repo.Get(ctx, id)
}
