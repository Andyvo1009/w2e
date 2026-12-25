package earning

import (
	"context"
	"errors"
	"sync"
	"testing"
	"time"

	"github.com/Andyvo1009/w2e/backend/internal/wallet"
	"github.com/jackc/pgx/v5"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestPolicyFor(t *testing.T) {
	v1 := Policy{Version: 1, EffectiveFrom: date(2026, 1, 1)}
	v2 := Policy{Version: 2, EffectiveFrom: date(2027, 3, 1)}
	newestFirst := []Policy{v2, v1}
	tests := []struct {
		name    string
		day     time.Time
		version int32
		found   bool
	}{
		{"before any policy", date(2025, 12, 31), 0, false},
		{"first effective day", date(2026, 1, 1), 1, true},
		{"day before a new policy", date(2027, 2, 28), 1, true},
		{"new policy's first day", date(2027, 3, 1), 2, true},
		{"after the newest policy", date(2028, 1, 1), 2, true},
	}
	for _, test := range tests {
		t.Run(test.name, func(t *testing.T) {
			policy, found := policyFor(newestFirst, test.day)
			assert.Equal(t, test.found, found)
			assert.Equal(t, test.version, policy.Version)
		})
	}
}

func TestAwardDays(t *testing.T) {
	ctx := t.Context()
	pool := testPool(t)
	service := testService(t, pool)
	walker, other := createUser(t, pool), createUser(t, pool)
	day := date(2026, 12, 21)

	award := func(steps int32) Award {
		t.Helper()
		awards, err := service.AwardDays(ctx, walker, []DayTotal{{day, steps}})
		require.NoError(t, err)
		require.Len(t, awards, 1)
		assert.True(t, awards[0].Day.Equal(day))
		assert.EqualValues(t, 1, awards[0].PolicyVersion)
		return awards[0]
	}

	assert.EqualValues(t, 19, award(1_999).Points, "1,999 steps should earn 19 points")
	assert.EqualValues(t, 19, award(1_999).Points, "a replay should not add points")
	entries, total := credits(t, pool, walker, day)
	assert.Equal(t, 1, entries, "a replay should not post a second credit")
	assert.EqualValues(t, 19, total)
	assert.EqualValues(t, 25, award(2_500).Points, "a higher total should raise the award")
	entries, total = credits(t, pool, walker, day)
	assert.Equal(t, 2, entries, "a higher total should post one more credit")
	assert.EqualValues(t, 25, total, "the second credit should be only the difference")
	kept := award(1_000)
	assert.EqualValues(t, 25, kept.Points, "a lower total should keep the highest award")
	assert.EqualValues(t, 2_500, kept.EligibleSteps, "the award should keep the steps that earned it")
	entries, _ = credits(t, pool, walker, day)
	assert.Equal(t, 2, entries, "a lower total should not post anything")
	assert.EqualValues(t, 100, award(25_000).Points, "the daily cap should hold")

	var wg sync.WaitGroup
	concurrentDay := date(2026, 12, 20)
	for i := range 20 {
		wg.Go(func() {
			_, err := service.AwardDays(ctx, walker, []DayTotal{{concurrentDay, int32(7_000 + i*100)}, {day, 30_000}})
			assert.NoError(t, err)
		})
	}
	wg.Wait()
	saved, err := service.DayAward(ctx, walker, concurrentDay)
	require.NoError(t, err)
	require.NotNil(t, saved)
	assert.EqualValues(t, 89, saved.Points, "concurrent awards should keep the highest")
	_, total = credits(t, pool, walker, concurrentDay)
	assert.EqualValues(t, 89, total, "concurrent awards should credit the highest award exactly once")

	batch, err := service.AwardDays(ctx, walker, []DayTotal{{day, 0}, {date(2026, 12, 19), 450}})
	require.NoError(t, err)
	require.Len(t, batch, 2)
	assert.True(t, batch[0].Day.Equal(date(2026, 12, 19)), "awards should be returned by day")
	assert.EqualValues(t, 4, batch[0].Points)
	assert.EqualValues(t, 100, batch[1].Points)

	_, err = service.AwardDays(ctx, walker, []DayTotal{{date(2025, 12, 31), 5_000}})
	assert.ErrorIs(t, err, ErrNoPolicy, "a day before the first policy should not earn")

	none, err := service.DayAward(ctx, other, day)
	require.NoError(t, err)
	assert.Nil(t, none, "users should not see each other's awards")
	assert.EqualValues(t, 193, requireBalanceMatchesAwards(t, pool, walker), "100 + 89 + 4 points")
	assert.Zero(t, requireBalanceMatchesAwards(t, pool, other))

	_, err = pool.Exec(ctx, "DELETE FROM users WHERE id = $1", walker)
	require.NoError(t, err)
	var remaining int
	require.NoError(t, pool.QueryRow(ctx, "SELECT COUNT(*) FROM daily_point_awards WHERE user_id = $1", walker).Scan(&remaining))
	assert.Zero(t, remaining, "deleting the user should remove their awards")
}

func TestAwardDaysUsesThePolicyForEachDay(t *testing.T) {
	ctx := t.Context()
	pool := testPool(t)
	// A far-future policy keeps this test away from days other tests award.
	_, err := pool.Exec(ctx, `
		INSERT INTO earning_policies (version, steps_per_point, daily_cap, effective_from)
		VALUES (900, 50, 40, DATE '2099-01-01')
	`)
	require.NoError(t, err)
	t.Cleanup(func() {
		_, err := pool.Exec(context.Background(), "DELETE FROM earning_policies WHERE version = 900")
		assert.NoError(t, err)
	})
	userID := createUser(t, pool)

	awards, err := testService(t, pool).AwardDays(ctx, userID, []DayTotal{
		{date(2098, 12, 31), 1_000},
		{date(2099, 1, 1), 1_000},
	})
	require.NoError(t, err)
	require.Len(t, awards, 2)
	assert.Equal(t, Award{date(2098, 12, 31), 1_000, 10, 1}, awards[0])
	assert.Equal(t, Award{date(2099, 1, 1), 1_000, 20, 900}, awards[1])
}

type failingLedger struct{}

func (failingLedger) CreditUpToTx(context.Context, pgx.Tx, string, wallet.Reason, string, int32) (wallet.Posted, bool, error) {
	return wallet.Posted{}, false, errors.New("ledger unavailable")
}

func (failingLedger) Credited(context.Context, string, wallet.Reason) (int64, error) {
	return 0, errors.New("ledger unavailable")
}

func TestAwardDaysRollsBackWhenCreditFails(t *testing.T) {
	ctx := t.Context()
	pool := testPool(t)
	walker := createUser(t, pool)
	day := date(2026, 12, 18)

	_, err := NewService(NewPostgresRepo(pool), failingLedger{}, testService(t, pool).challenges).AwardDays(ctx, walker, []DayTotal{{day, 5_000}})
	require.Error(t, err)

	award, err := testService(t, pool).DayAward(ctx, walker, day)
	require.NoError(t, err)
	assert.Nil(t, award, "an award should not be saved without its credit")

	awards, err := testService(t, pool).AwardDays(ctx, walker, []DayTotal{{day, 5_000}})
	require.NoError(t, err, "the client's retry should award and credit the day")
	require.Len(t, awards, 1)
	assert.EqualValues(t, 50, requireBalanceMatchesAwards(t, pool, walker))
}
