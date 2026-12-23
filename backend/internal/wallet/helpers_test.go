package wallet

import (
	"context"
	"os"
	"testing"

	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func testPool(t *testing.T) *pgxpool.Pool {
	t.Helper()
	databaseURL := os.Getenv("AUTH_TEST_DATABASE_URL")
	if databaseURL == "" {
		t.Skip("set AUTH_TEST_DATABASE_URL to a migrated test database")
	}

	pool, err := pgxpool.New(t.Context(), databaseURL)
	require.NoError(t, err)
	t.Cleanup(pool.Close)
	return pool
}

func createUser(t *testing.T, pool *pgxpool.Pool) string {
	t.Helper()
	var id string
	require.NoError(t, pool.QueryRow(t.Context(), "INSERT INTO users (id) VALUES (gen_random_uuid()) RETURNING id::text").Scan(&id))
	t.Cleanup(func() {
		_, err := pool.Exec(context.Background(), "DELETE FROM users WHERE id = $1", id)
		assert.NoError(t, err)
	})
	return id
}

// requireConsistent checks the wallet balance against the ledger and returns it.
func requireConsistent(t *testing.T, pool *pgxpool.Pool, userID string) int32 {
	t.Helper()
	var balance, sum int64
	var entries int
	require.NoError(t, pool.QueryRow(t.Context(), `
		SELECT COALESCE((SELECT balance FROM wallets WHERE user_id = $1), 0),
			COALESCE(SUM(amount), 0), COUNT(*)
		FROM points_ledger_entries WHERE user_id = $1
	`, userID).Scan(&balance, &sum, &entries))
	require.Equal(t, sum, balance, "the wallet balance should equal the ledger sum")

	if entries > 0 {
		var last int64
		require.NoError(t, pool.QueryRow(t.Context(), `
			SELECT balance_after FROM points_ledger_entries WHERE user_id = $1 ORDER BY id DESC LIMIT 1
		`, userID).Scan(&last))
		require.Equal(t, balance, last, "the newest entry should record the current balance")
	}
	return int32(balance)
}

func credit(amount int32, key string) Entry {
	return Entry{Kind: KindCredit, Amount: amount, Reason: ReasonDailyAward, Reference: "2026-12-22", IdempotencyKey: key}
}

func debit(amount int32, key string) Entry {
	return Entry{Kind: KindDebit, Amount: -amount, Reason: ReasonRedemption, Reference: key, IdempotencyKey: key}
}
