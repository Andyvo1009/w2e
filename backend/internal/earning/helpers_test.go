package earning

import (
	"context"
	"os"
	"testing"
	"time"

	"github.com/Andyvo1009/w2e/backend/internal/challenge"
	"github.com/Andyvo1009/w2e/backend/internal/wallet"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func date(year int, month time.Month, day int) time.Time {
	return time.Date(year, month, day, 0, 0, 0, 0, time.UTC)
}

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

func testService(t *testing.T, pool *pgxpool.Pool) *Service {
	t.Helper()
	challenges, err := challenge.NewService(challenge.NewPostgresRepo(pool))
	require.NoError(t, err)
	return NewService(NewPostgresRepo(pool), wallet.NewService(wallet.NewPostgresRepo(pool)), challenges)
}

// credits returns how many daily award credits a day has and their total.
func credits(t *testing.T, pool *pgxpool.Pool, userID string, day time.Time) (entries int, total int32) {
	t.Helper()
	require.NoError(t, pool.QueryRow(t.Context(), `
		SELECT COUNT(*), COALESCE(SUM(amount), 0) FROM points_ledger_entries
		WHERE user_id = $1 AND reason = 'daily_award' AND reference = $2
	`, userID, day.Format(time.DateOnly)).Scan(&entries, &total))
	return entries, total
}

// requireBalanceMatchesAwards checks that the wallet holds exactly the user's awarded points.
func requireBalanceMatchesAwards(t *testing.T, pool *pgxpool.Pool, userID string) int32 {
	t.Helper()
	var balance, ledger, awarded int64
	require.NoError(t, pool.QueryRow(t.Context(), `
		SELECT COALESCE((SELECT balance FROM wallets WHERE user_id = $1), 0),
			COALESCE((SELECT SUM(amount) FROM points_ledger_entries WHERE user_id = $1), 0),
			COALESCE((SELECT SUM(points) FROM daily_point_awards WHERE user_id = $1), 0)
	`, userID).Scan(&balance, &ledger, &awarded))
	require.Equal(t, ledger, balance, "the wallet balance should equal the ledger sum")
	require.Equal(t, awarded, ledger, "the ledger should credit exactly the awarded points")
	return int32(balance)
}
