package challenge_test

import (
	"sync"
	"testing"
	"uuid"

	"github.com/Andyvo1009/w2e/backend/internal/earning"
	"github.com/Andyvo1009/w2e/backend/internal/wallet"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

// flag makes a day suspicious enough to be held.
func (f *fixture) flag(d int) {
	f.t.Helper()
	_, err := f.pool.Exec(f.t.Context(), "INSERT INTO step_flags (user_id, day, rule, steps) VALUES ($1, $2, 'high_volume', 60000)", f.userID, day(d))
	require.NoError(f.t, err)
}

func (f *fixture) decide(d int, decision earning.Decision) {
	f.t.Helper()
	var id int64
	require.NoError(f.t, f.pool.QueryRow(f.t.Context(), "SELECT id FROM award_holds WHERE user_id = $1 AND day = $2", f.userID, day(d)).Scan(&id))
	require.NoError(f.t, f.earning.DecideHold(f.t.Context(), id, earning.HoldDecision{Decision: decision, OperatorID: operatorID, Note: "Reviewed"}))
}

func (f *fixture) hold() wallet.Hold {
	f.t.Helper()
	hold, err := f.earning.Hold(f.t.Context(), f.userID)
	require.NoError(f.t, err)
	return hold
}

func TestRewardWaitsForTheDayItNeeds(t *testing.T) {
	f := newFixture(t)
	id := f.start(20_000, points(300))
	device := uuid.New().String()
	f.sync(device, 10, 12_000, 0) // fully credited before it is flagged
	f.flag(10)
	f.sync(device, 11, 9_000, 0)

	f.requirePaid(id, 0, 0)
	assert.Equal(t, wallet.Hold{Active: true, Points: 300}, f.hold(), "only the reward is on hold")
	f.at(12)
	progress := f.progress()
	assert.True(t, progress.Reached)
	assert.False(t, progress.Credited)

	holds, err := f.earning.Holds(t.Context(), false, 0, 1_000)
	require.NoError(t, err)
	for _, hold := range holds {
		if hold.UserID == f.userID {
			assert.Zero(t, hold.Points)
			assert.EqualValues(t, 300, hold.RewardPoints)
			assert.EqualValues(t, 12_000, hold.Steps)
		}
	}
	f.decide(10, earning.DecisionApproved)
	f.requirePaid(id, 1, 300)
	assert.Zero(t, f.hold())
	f.sync(device, 11, 10_000, 0)
	f.requirePaid(id, 1, 300)
}

func TestRewardThatDoesNotNeedTheHeldDayIsPaid(t *testing.T) {
	f := newFixture(t)
	id := f.start(20_000, points(300))
	device := uuid.New().String()
	f.flag(10)
	f.sync(device, 10, 50_000, 0)
	assert.EqualValues(t, 400, f.hold().Points)
	f.sync(device, 11, 10_000, 0)
	f.requirePaid(id, 0, 0)
	f.sync(device, 12, 10_000, 0)
	f.requirePaid(id, 1, 300)
	assert.EqualValues(t, 100, f.hold().Points, "only the suspicious day still waits")
}

func TestRejectedDayDoesNotCountTowardsTheReward(t *testing.T) {
	f := newFixture(t)
	id := f.start(20_000, points(300))
	device := uuid.New().String()
	f.flag(10)
	f.sync(device, 10, 50_000, 0)
	f.sync(device, 11, 8_000, 0)
	f.decide(10, earning.DecisionRejected)

	f.requirePaid(id, 0, 0)
	assert.Equal(t, wallet.Hold{Rejected: 400}, f.hold(), "the day's points and the reward were not added")
	f.at(12)
	progress := f.progress()
	assert.EqualValues(t, 8_000, progress.Steps)
	assert.False(t, progress.Reached)

	f.sync(device, 12, 12_000, 0)
	f.requirePaid(id, 1, 300)
	assert.True(t, f.progress().Reached, "other days can still earn the reward")
	assert.Equal(t, wallet.Hold{Rejected: 100}, f.hold())
}

func TestLowerTotalKeepsAHeldReward(t *testing.T) {
	f := newFixture(t)
	id := f.start(20_000, points(300))
	device := uuid.New().String()
	f.flag(10)
	f.sync(device, 10, 20_000, 0)
	f.sync(device, 10, 5_000, 0)
	f.decide(10, earning.DecisionApproved)
	f.requirePaid(id, 1, 300)
}

func TestApprovalRacingSyncsPaysTheRewardOnce(t *testing.T) {
	f := newFixture(t)
	id := f.start(30_000, points(300))
	device := uuid.New().String()
	f.flag(10)
	f.sync(device, 10, 20_000, 0)

	var wg sync.WaitGroup
	for range 3 {
		for d := 11; d <= 13; d++ {
			wg.Go(func() { f.sync(device, d, 5_000, 0) })
		}
	}
	wg.Go(func() { f.decide(10, earning.DecisionApproved) })
	wg.Wait()
	f.requirePaid(id, 1, 300)
	assert.Zero(t, f.hold())
}
