package wallet

import (
	"context"
	"fmt"
	"strings"
	"sync"
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestEntryValidate(t *testing.T) {
	tests := []struct {
		name  string
		entry Entry
		valid bool
	}{
		{"credit", credit(10, "k"), true},
		{"debit", debit(10, "k"), true},
		{"negative adjustment", Entry{KindAdjustment, -5, ReasonAdjustment, "ticket-1", "k"}, true},
		{"positive adjustment", Entry{KindAdjustment, 5, ReasonAdjustment, "ticket-1", "k"}, true},
		{"zero amount", credit(0, "k"), false},
		{"negative credit", credit(-10, "k"), false},
		{"positive debit", Entry{KindDebit, 10, ReasonRedemption, "r", "k"}, false},
		{"unknown kind", Entry{"bonus", 10, ReasonAdjustment, "r", "k"}, false},
		{"unknown reason", Entry{KindCredit, 10, "gift", "r", "k"}, false},
		{"empty key", credit(10, ""), false},
		{"key too long", credit(10, strings.Repeat("k", maxKeyLength+1)), false},
	}
	for _, test := range tests {
		t.Run(test.name, func(t *testing.T) {
			err := test.entry.validate()
			if test.valid {
				assert.NoError(t, err)
			} else {
				assert.ErrorIs(t, err, ErrInvalidEntry)
			}
		})
	}
}

func TestPost(t *testing.T) {
	ctx := t.Context()
	pool := testPool(t)
	service := NewService(NewPostgresRepo(pool))
	walker, other := createUser(t, pool), createUser(t, pool)

	balance, err := service.Balance(ctx, walker)
	require.NoError(t, err)
	assert.Zero(t, balance, "a new user should have an empty wallet")

	first, err := service.Post(ctx, walker, credit(64, "award:1"))
	require.NoError(t, err)
	assert.EqualValues(t, 64, first.BalanceAfter)
	assert.False(t, first.Replayed)

	spent, err := service.Post(ctx, walker, debit(40, "redeem:1"))
	require.NoError(t, err)
	assert.EqualValues(t, 24, spent.BalanceAfter)

	_, err = service.Post(ctx, walker, debit(25, "redeem:2"))
	require.ErrorIs(t, err, ErrInsufficientBalance)
	assert.EqualValues(t, 24, requireConsistent(t, pool, walker), "a rejected debit should change nothing")

	replay, err := service.Post(ctx, walker, credit(64, "award:1"))
	require.NoError(t, err)
	assert.True(t, replay.Replayed)
	assert.Equal(t, first.ID, replay.ID, "a replay should return the original entry")
	assert.EqualValues(t, 64, replay.BalanceAfter, "a replay should report the original balance")

	_, err = service.Post(ctx, walker, credit(70, "award:1"))
	require.ErrorIs(t, err, ErrIdempotencyConflict)
	_, err = service.Post(ctx, walker, Entry{KindDebit, -64, ReasonRedemption, "x", "award:1"})
	require.ErrorIs(t, err, ErrIdempotencyConflict)

	_, err = service.Post(ctx, walker, credit(0, "award:2"))
	require.ErrorIs(t, err, ErrInvalidEntry)

	balance, err = service.Balance(ctx, walker)
	require.NoError(t, err)
	assert.EqualValues(t, 24, balance)
	assert.EqualValues(t, 24, requireConsistent(t, pool, walker))

	sameKey, err := service.Post(ctx, other, credit(5, "award:1"))
	require.NoError(t, err)
	assert.False(t, sameKey.Replayed, "idempotency keys should be scoped to one user")
	assert.EqualValues(t, 5, requireConsistent(t, pool, other))
}

func TestPostTxRollsBackWithCaller(t *testing.T) {
	ctx := t.Context()
	pool := testPool(t)
	service := NewService(NewPostgresRepo(pool))
	walker := createUser(t, pool)

	tx, err := pool.Begin(ctx)
	require.NoError(t, err)
	posted, err := service.PostTx(ctx, tx, walker, credit(30, "award:rollback"))
	require.NoError(t, err)
	assert.EqualValues(t, 30, posted.BalanceAfter)
	require.NoError(t, tx.Rollback(ctx))

	assert.Zero(t, requireConsistent(t, pool, walker), "a rolled-back caller should leave no entry")
	posted, err = service.Post(ctx, walker, credit(30, "award:rollback"))
	require.NoError(t, err)
	assert.False(t, posted.Replayed, "the key should be free again after the rollback")
}

func TestCreditUpTo(t *testing.T) {
	ctx := t.Context()
	pool := testPool(t)
	service := NewService(NewPostgresRepo(pool))
	walker := createUser(t, pool)

	creditUpTo := func(reference string, total int32) (Posted, bool) {
		t.Helper()
		tx, err := pool.Begin(ctx)
		require.NoError(t, err)
		defer func() { _ = tx.Rollback(ctx) }()
		posted, ok, err := service.CreditUpToTx(ctx, tx, walker, ReasonDailyAward, reference, total)
		require.NoError(t, err)
		require.NoError(t, tx.Commit(ctx))
		return posted, ok
	}

	posted, ok := creditUpTo("2026-12-21", 19)
	require.True(t, ok)
	assert.EqualValues(t, 19, posted.Amount)
	_, ok = creditUpTo("2026-12-21", 19)
	assert.False(t, ok, "the same total should post nothing")
	posted, ok = creditUpTo("2026-12-21", 25)
	require.True(t, ok)
	assert.EqualValues(t, 6, posted.Amount, "a higher total should post only the difference")
	_, ok = creditUpTo("2026-12-21", 10)
	assert.False(t, ok, "a lower total should post nothing")
	_, ok = creditUpTo("2026-12-22", 0)
	assert.False(t, ok, "a zero total should post nothing")
	posted, ok = creditUpTo("2026-12-22", 40)
	require.True(t, ok)
	assert.EqualValues(t, 40, posted.Amount, "each reference should be credited separately")
	assert.EqualValues(t, 65, requireConsistent(t, pool, walker))

	tx, err := pool.Begin(ctx)
	require.NoError(t, err)
	defer func() { _ = tx.Rollback(ctx) }()
	for _, invalid := range []struct {
		reason    Reason
		reference string
		total     int32
	}{
		{"gift", "2026-12-23", 10},
		{ReasonDailyAward, "", 10},
		{ReasonDailyAward, "2026-12-23", -1},
	} {
		_, _, err := service.CreditUpToTx(ctx, tx, walker, invalid.reason, invalid.reference, invalid.total)
		assert.ErrorIs(t, err, ErrInvalidEntry)
	}
}

func TestConcurrentPostsKeepBalanceConsistent(t *testing.T) {
	ctx := t.Context()
	pool := testPool(t)
	service := NewService(NewPostgresRepo(pool))
	walker := createUser(t, pool)
	_, err := service.Post(ctx, walker, credit(50, "seed"))
	require.NoError(t, err)

	// 20 debits of 10 race for 50 points: exactly five can succeed. Each credit
	// is sent twice to check that concurrent replays credit once.
	var wg sync.WaitGroup
	var mu sync.Mutex
	debited := 0
	for i := range 20 {
		wg.Go(func() {
			_, err := service.Post(ctx, walker, debit(10, fmt.Sprintf("redeem:%d", i)))
			if err == nil {
				mu.Lock()
				debited++
				mu.Unlock()
				return
			}
			assert.ErrorIs(t, err, ErrInsufficientBalance)
		})
	}
	for i := range 10 {
		for range 2 {
			wg.Go(func() {
				_, err := service.Post(ctx, walker, credit(1, fmt.Sprintf("award:%d", i)))
				assert.NoError(t, err)
			})
		}
	}
	wg.Wait()

	assert.GreaterOrEqual(t, debited, 5, "at least the seeded points should be spendable")
	assert.LessOrEqual(t, debited, 6, "debits should never spend more than was credited")
	assert.EqualValues(t, 60-10*debited, requireConsistent(t, pool, walker))
	var credits int
	require.NoError(t, pool.QueryRow(ctx, `
		SELECT COUNT(*) FROM points_ledger_entries WHERE user_id = $1 AND kind = 'credit' AND idempotency_key LIKE 'award:%'
	`, walker).Scan(&credits))
	assert.Equal(t, 10, credits, "each concurrent replay should credit once")
}

func TestLedgerIsAppendOnly(t *testing.T) {
	ctx := t.Context()
	pool := testPool(t)
	service := NewService(NewPostgresRepo(pool))
	walker := createUser(t, pool)
	_, err := service.Post(ctx, walker, credit(10, "award:append-only"))
	require.NoError(t, err)

	_, err = pool.Exec(ctx, "UPDATE points_ledger_entries SET amount = 100 WHERE user_id = $1", walker)
	require.ErrorContains(t, err, "append-only")
	_, err = pool.Exec(ctx, "DELETE FROM points_ledger_entries WHERE user_id = $1", walker)
	require.ErrorContains(t, err, "append-only")
	assert.EqualValues(t, 10, requireConsistent(t, pool, walker))

	_, err = pool.Exec(ctx, "DELETE FROM users WHERE id = $1", walker)
	require.NoError(t, err, "deleting the account should remove its ledger")
	var left int
	require.NoError(t, pool.QueryRow(context.Background(), `
		SELECT (SELECT COUNT(*) FROM points_ledger_entries WHERE user_id = $1)
			+ (SELECT COUNT(*) FROM wallets WHERE user_id = $1)
	`, walker).Scan(&left))
	assert.Zero(t, left)
}

func TestTransactions(t *testing.T) {
	ctx := t.Context()
	pool := testPool(t)
	service := NewService(NewPostgresRepo(pool))
	walker, other := createUser(t, pool), createUser(t, pool)

	page, next, err := service.Transactions(ctx, walker, 0, 2)
	require.NoError(t, err)
	assert.Empty(t, page, "a new user should have no history")
	assert.Zero(t, next)

	var ids []int64
	post := func(userID string, entry Entry) {
		t.Helper()
		posted, err := service.Post(ctx, userID, entry)
		require.NoError(t, err)
		if userID == walker {
			ids = append(ids, posted.ID)
		}
	}
	post(walker, credit(50, "award:1"))
	post(other, credit(5, "award:1"))
	post(walker, debit(20, "redeem:1"))
	post(walker, credit(10, "award:2"))
	post(walker, Entry{KindAdjustment, -4, ReasonAdjustment, "case-42", "adjust:1"})

	first, next, err := service.Transactions(ctx, walker, 0, 2)
	require.NoError(t, err)
	require.Len(t, first, 2)
	assert.Equal(t, []int64{ids[3], ids[2]}, []int64{first[0].ID, first[1].ID}, "the newest entries should come first")
	assert.Equal(t, KindAdjustment, first[0].Kind)
	assert.EqualValues(t, -4, first[0].Amount)
	assert.EqualValues(t, 36, first[0].BalanceAfter)
	assert.Equal(t, "case-42", first[0].Reference)
	assert.Equal(t, ids[2], next)

	// An entry posted between two reads must not shift the next page.
	latest := ids[3]
	post(walker, credit(1, "award:3"))
	second, next, err := service.Transactions(ctx, walker, next, 2)
	require.NoError(t, err)
	require.Len(t, second, 2)
	assert.Equal(t, []int64{ids[1], ids[0]}, []int64{second[0].ID, second[1].ID}, "pages should not repeat or skip entries")
	assert.Zero(t, next, "a full last page should not promise another one")

	newest, _, err := service.Transactions(ctx, walker, 0, 1)
	require.NoError(t, err)
	require.Len(t, newest, 1)
	assert.Greater(t, newest[0].ID, latest)

	theirs, next, err := service.Transactions(ctx, other, 0, 50)
	require.NoError(t, err)
	require.Len(t, theirs, 1, "users should only see their own entries")
	assert.Zero(t, next)
}
