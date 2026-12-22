package wallet

import (
	"context"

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

// CreditUpToTx credits, inside the caller's transaction, whatever is missing for
// reason and reference to reach total. Calling it again with the same or a lower
// total posts nothing; a higher total posts only the difference.
func (s *Service) CreditUpToTx(ctx context.Context, tx pgx.Tx, userID string, reason Reason, reference string, total int32) (Posted, bool, error) {
	if !reason.valid() || reference == "" || total < 0 {
		return Posted{}, false, ErrInvalidEntry
	}
	return s.repo.CreditUpTo(ctx, tx, userID, reason, reference, total)
}

func (s *Service) Balance(ctx context.Context, userID string) (int32, error) {
	return s.repo.Balance(ctx, userID)
}
