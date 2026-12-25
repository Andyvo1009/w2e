package earning

import (
	"strings"
	"sync"
	"testing"

	"github.com/Andyvo1009/w2e/backend/internal/wallet"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

const operatorID = "00000000-0000-4000-8000-0000000000aa"

func balance(t *testing.T, pool *pgxpool.Pool, userID string) int32 {
	t.Helper()
	balance, err := wallet.NewService(wallet.NewPostgresRepo(pool)).Balance(t.Context(), userID)
	require.NoError(t, err)
	return balance
}

func TestSuspendHoldsPointsUntilRestored(t *testing.T) {
	ctx := t.Context()
	pool := testPool(t)
	service := testService(t, pool)
	walker := createUser(t, pool)
	first, second := date(2026, 12, 20), date(2026, 12, 21)

	_, err := service.AwardDays(ctx, walker, []DayTotal{{first, 1_000}})
	require.NoError(t, err)
	require.EqualValues(t, 10, balance(t, pool, walker))
	hold, err := service.Hold(ctx, walker)
	require.NoError(t, err)
	assert.Zero(t, hold, "an account that was never suspended should have nothing on hold")

	require.NoError(t, service.SetSuspended(ctx, walker, operatorID, true, "  Many step jumps  "))
	require.NoError(t, service.SetSuspended(ctx, walker, operatorID, true, "Again"), "suspending twice should be safe")

	awards, err := service.AwardDays(ctx, walker, []DayTotal{{first, 3_000}, {second, 2_000}})
	require.NoError(t, err)
	assert.EqualValues(t, 30, awards[0].Points, "awards should still be recorded while suspended")
	assert.EqualValues(t, 20, awards[1].Points)
	assert.EqualValues(t, 10, balance(t, pool, walker), "a suspended account should not be credited")

	status, err := service.Status(ctx, walker, 10)
	require.NoError(t, err)
	assert.True(t, status.Suspended)
	assert.EqualValues(t, 40, status.Held, "the raise and the new day should be held")
	hold, err = service.Hold(ctx, walker)
	require.NoError(t, err)
	assert.Equal(t, wallet.Hold{Active: true, Points: 40}, hold)
	require.Len(t, status.Changes, 1, "a repeated suspension should not add to the audit trail")
	assert.Equal(t, StatusChange{OperatorID: operatorID, Suspended: true, Note: "Many step jumps", CreatedAt: status.Changes[0].CreatedAt}, status.Changes[0])

	require.NoError(t, service.SetSuspended(ctx, walker, operatorID, false, "Reviewed: genuine walks"))
	assert.EqualValues(t, 50, requireBalanceMatchesAwards(t, pool, walker), "restoring should credit every held point")
	require.NoError(t, service.SetSuspended(ctx, walker, operatorID, false, "Again"))
	assert.EqualValues(t, 50, requireBalanceMatchesAwards(t, pool, walker), "restoring twice should credit nothing more")

	status, err = service.Status(ctx, walker, 10)
	require.NoError(t, err)
	assert.False(t, status.Suspended)
	assert.Zero(t, status.Held)
	hold, err = service.Hold(ctx, walker)
	require.NoError(t, err)
	assert.Zero(t, hold, "a restored account should have nothing on hold")
	require.Len(t, status.Changes, 2)
	assert.False(t, status.Changes[0].Suspended, "the trail should be newest first")
	assert.Equal(t, "Reviewed: genuine walks", status.Changes[0].Note)

	_, err = service.AwardDays(ctx, walker, []DayTotal{{second, 2_500}})
	require.NoError(t, err)
	assert.EqualValues(t, 55, requireBalanceMatchesAwards(t, pool, walker), "a restored account should earn again")
}

func TestSuspensionRejections(t *testing.T) {
	ctx := t.Context()
	pool := testPool(t)
	service := testService(t, pool)
	walker := createUser(t, pool)

	for name, note := range map[string]string{
		"empty":   "",
		"spaces":  "   ",
		"long":    strings.Repeat("a", 501),
		"control": "bad\x00note",
	} {
		t.Run(name, func(t *testing.T) {
			assert.ErrorIs(t, service.SetSuspended(ctx, walker, operatorID, true, note), ErrInvalidNote)
		})
	}
	assert.NoError(t, service.SetSuspended(ctx, walker, operatorID, true, strings.Repeat("ư", 500)), "500 characters should fit")
	assert.NoError(t, service.SetSuspended(ctx, walker, operatorID, false, "Line one\nline two"), "a note can span lines")

	const missing = "00000000-0000-4000-8000-000000000099"
	assert.ErrorIs(t, service.SetSuspended(ctx, missing, operatorID, true, "Missing"), ErrUserNotFound)
	_, err := service.Status(ctx, missing, 10)
	assert.ErrorIs(t, err, ErrUserNotFound)
}

func TestRestoreRacingSyncsCreditsEachPointOnce(t *testing.T) {
	ctx := t.Context()
	pool := testPool(t)
	service := testService(t, pool)
	walker := createUser(t, pool)
	require.NoError(t, service.SetSuspended(ctx, walker, operatorID, true, "Review"))

	var wg sync.WaitGroup
	for i := range 20 {
		wg.Go(func() {
			day := date(2026, 12, 1+i%5)
			_, err := service.AwardDays(ctx, walker, []DayTotal{{day, int32(1_000 + i*100)}})
			assert.NoError(t, err)
		})
		if i == 10 {
			wg.Go(func() {
				assert.NoError(t, service.SetSuspended(ctx, walker, operatorID, false, "Cleared"))
			})
		}
	}
	wg.Wait()
	requireBalanceMatchesAwards(t, pool, walker)
	status, err := service.Status(ctx, walker, 10)
	require.NoError(t, err)
	assert.Zero(t, status.Held)
}

func TestStatusChangesAreAppendOnly(t *testing.T) {
	ctx := t.Context()
	pool := testPool(t)
	service := testService(t, pool)
	walker := createUser(t, pool)
	require.NoError(t, service.SetSuspended(ctx, walker, operatorID, true, "Review"))

	_, err := pool.Exec(ctx, "UPDATE earning_status_changes SET note = 'edited' WHERE user_id = $1", walker)
	assert.ErrorContains(t, err, "append-only")
	_, err = pool.Exec(ctx, "DELETE FROM earning_status_changes WHERE user_id = $1", walker)
	assert.ErrorContains(t, err, "append-only")

	_, err = pool.Exec(ctx, "DELETE FROM users WHERE id = $1", walker)
	require.NoError(t, err, "deleting the account should remove its trail")
	var left int
	require.NoError(t, pool.QueryRow(ctx, "SELECT COUNT(*) FROM earning_status_changes WHERE user_id = $1", walker).Scan(&left))
	assert.Zero(t, left)
}
