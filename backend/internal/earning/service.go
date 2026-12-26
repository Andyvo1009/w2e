package earning

import (
	"context"
	"errors"
	"fmt"
	"time"

	"github.com/Andyvo1009/w2e/backend/internal/challenge"
	"github.com/Andyvo1009/w2e/backend/internal/wallet"
	"github.com/jackc/pgx/v5"
)

var ErrNoPolicy = errors.New("no earning policy for the day")

// Ledger credits award points inside the transaction that saves the award.
type Ledger interface {
	CreditUpToTx(ctx context.Context, tx pgx.Tx, userID string, reason wallet.Reason, reference string, total int32) (wallet.Posted, bool, error)
}

// Challenges records the challenge rewards that a user's steps reach. They are credited or
// held together with the daily awards.
type Challenges interface {
	RecordRewardsTx(ctx context.Context, tx pgx.Tx, userID string, days []time.Time) error
	PayableRewardsTx(ctx context.Context, tx pgx.Tx, userID string) ([]challenge.Reward, error)
	Uncredited(ctx context.Context, userID string, rejectedSince time.Time) (challenge.Uncredited, error)
}

type Service struct {
	repo       *PostgresRepo
	ledger     Ledger
	challenges Challenges
}

func NewService(repo *PostgresRepo, ledger Ledger, challenges Challenges) *Service {
	return &Service{repo: repo, ledger: ledger, challenges: challenges}
}

// AwardDays applies each day's earning policy to its eligible steps, records the challenge
// rewards that the days complete, credits any increase to the wallet unless earning is
// suspended or the day is on hold, and returns the stored awards by day. Calling it again
// with the same or lower totals returns the existing awards and credits nothing.
func (s *Service) AwardDays(ctx context.Context, userID string, totals []DayTotal) ([]Award, error) {
	if len(totals) == 0 {
		return nil, nil
	}
	policies, err := s.repo.Policies(ctx)
	if err != nil {
		return nil, fmt.Errorf("load earning policies: %w", err)
	}
	awards := make([]Award, len(totals))
	days := make([]time.Time, len(totals))
	for i, total := range totals {
		policy, ok := policyFor(policies, total.Day)
		if !ok {
			return nil, fmt.Errorf("%w: %s", ErrNoPolicy, total.Day.Format(time.DateOnly))
		}
		days[i] = total.Day
		awards[i] = Award{
			Day:           total.Day,
			EligibleSteps: max(total.Steps, 0),
			Points:        policy.Points(total.Steps),
			PolicyVersion: policy.Version,
		}
	}
	return s.repo.SaveAwards(ctx, userID, awards, func(ctx context.Context, tx pgx.Tx) error {
		if err := s.challenges.RecordRewardsTx(ctx, tx, userID, days); err != nil {
			return fmt.Errorf("record challenge rewards: %w", err)
		}
		// A suspended account's awards are all held until an operator restores earning, so
		// its days need no hold of their own.
		suspended, err := s.repo.suspendedTx(ctx, tx, userID)
		if err != nil || suspended {
			return err
		}
		if err := s.repo.holdSuspiciousDays(ctx, tx, userID, days); err != nil {
			return fmt.Errorf("hold suspicious days: %w", err)
		}
		return s.creditTx(ctx, tx, userID, days)
	})
}

// DayAward returns the day's award, or nil when it has none.
func (s *Service) DayAward(ctx context.Context, userID string, day time.Time) (*Award, error) {
	return s.repo.DayAward(ctx, userID, day)
}

// policyFor picks the latest policy effective on or before the day.
// policies must be ordered newest effective day first.
func policyFor(policies []Policy, day time.Time) (Policy, bool) {
	for _, policy := range policies {
		if !policy.EffectiveFrom.After(day) {
			return policy, true
		}
	}
	return Policy{}, false
}
