package analytics

import (
	"context"
	"os"
	"testing"
	"time"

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

// exec runs a statement that must succeed.
func exec(t *testing.T, pool *pgxpool.Pool, query string, args ...any) {
	t.Helper()
	_, err := pool.Exec(t.Context(), query, args...)
	require.NoError(t, err, query)
}

// createUser adds an account that signed up at 23:30 Vietnam time on signup.
func createUser(t *testing.T, pool *pgxpool.Pool, signup time.Time, role string) string {
	t.Helper()
	var id string
	require.NoError(t, pool.QueryRow(t.Context(), `
		INSERT INTO users (id, role, created_at) VALUES (gen_random_uuid(), $1, $2) RETURNING id::text
	`, role, signup.Add(23*time.Hour+30*time.Minute-7*time.Hour)).Scan(&id))
	t.Cleanup(func() {
		_, err := pool.Exec(context.Background(), "DELETE FROM users WHERE id = $1", id)
		assert.NoError(t, err)
	})
	return id
}

func day(year int, month time.Month, d int) time.Time {
	return time.Date(year, month, d, 0, 0, 0, 0, time.UTC)
}

func TestReport(t *testing.T) {
	ctx := t.Context()
	pool := testPool(t)
	service, err := NewService(NewPostgresRepo(pool))
	require.NoError(t, err)
	// A cohort day no other test uses, so the report sees only these accounts.
	signup := day(2020, 2, 3)
	cohort := Cohort{From: &signup, To: &signup}

	var partnerID, costed, uncosted string
	require.NoError(t, pool.QueryRow(ctx, "INSERT INTO partners (name) VALUES ('Analytics partner') RETURNING id::text").Scan(&partnerID))
	t.Cleanup(func() {
		for _, query := range []string{
			"DELETE FROM voucher_codes WHERE campaign_id IN (SELECT id FROM voucher_campaigns WHERE partner_id = $1)",
			"DELETE FROM voucher_campaigns WHERE partner_id = $1",
			"DELETE FROM partners WHERE id = $1",
		} {
			_, err := pool.Exec(context.Background(), query, partnerID)
			assert.NoError(t, err)
		}
	})
	campaign := func(cost *int64) string {
		var id string
		require.NoError(t, pool.QueryRow(ctx, `
			INSERT INTO voucher_campaigns (partner_id, title, category, points_price, terms, valid_days, unit_cost_vnd)
			VALUES ($1, 'Analytics voucher', 'coffee', 10, 'Terms', 30, $2) RETURNING id::text
		`, partnerID, cost).Scan(&id))
		return id
	}
	cost := int64(25_000)
	costed, uncosted = campaign(&cost), campaign(nil)

	walker := createUser(t, pool, signup, "customer")
	idle := createUser(t, pool, signup, "customer")
	operator := createUser(t, pool, signup, "operator")
	createUser(t, pool, day(2020, 2, 4), "customer") // outside the cohort

	exec(t, pool, "INSERT INTO health_consents (user_id, status, policy_version) VALUES ($1, 'granted', 1), ($2, 'denied', NULL), ($3, 'granted', 1)", walker, idle, operator)
	exec(t, pool, `
		INSERT INTO step_reports (user_id, day, source, device_id, steps, observed_at)
		VALUES ($1, '2020-02-04', 'healthkit', gen_random_uuid(), 6000, NOW())
	`, walker)
	exec(t, pool, `
		INSERT INTO daily_point_awards (user_id, day, policy_version, eligible_steps, points)
		VALUES ($1, '2020-02-04', 1, 6000, 60), ($1, '2020-02-05', 1, 3000, 30), ($2, '2020-02-04', 1, 9000, 90)
	`, walker, operator)
	for i, campaignID := range []string{costed, uncosted, costed} {
		var codeID string
		require.NoError(t, pool.QueryRow(ctx, "INSERT INTO voucher_codes (campaign_id, code, assigned_at) VALUES ($1, $2, NOW()) RETURNING id::text",
			campaignID, "ANALYTICS-"+partnerID+string(rune('A'+i))).Scan(&codeID))
		buyer := walker
		if i == 2 {
			buyer = operator
		}
		exec(t, pool, `
			INSERT INTO voucher_redemptions (user_id, code_id, idempotency_key, points_price, expires_at)
			VALUES ($1, $2, gen_random_uuid(), 40, NOW() + INTERVAL '30 days')
		`, buyer, codeID)
	}
	// Signing up counts as active on the sign-up day; the walker came back on days 1
	// and 7, the idle account on day 1 only.
	exec(t, pool, `
		INSERT INTO user_active_days (user_id, day) VALUES
			($1, '2020-02-03'), ($1, '2020-02-04'), ($1, '2020-02-10'),
			($2, '2020-02-03'), ($2, '2020-02-04'), ($3, '2020-02-04'), ($3, '2020-02-10')
	`, walker, idle, operator)

	// Three days after sign-up, day 7 has not ended, so nobody counts toward D7.
	service.now = func() time.Time { return time.Date(2020, 2, 6, 10, 0, 0, 0, service.location) }
	report, err := service.Report(ctx, cohort)
	require.NoError(t, err)
	assert.Equal(t, Report{
		Signups: 2, Consented: 1, Synced: 1,
		D1Eligible: 2, D1Retained: 2, D7Eligible: 0, D7Retained: 0,
		AwardDays: 2, AcceptedSteps: 9_000, Earners: 1, Redeemers: 1, Redemptions: 2,
		PointsAwarded: 90, PointsSpent: 80, RewardCostVND: 25_000, UncostedRedemptions: 1,
	}, report, "operators and other sign-up days should be left out")

	service.now = func() time.Time { return time.Date(2020, 2, 11, 0, 30, 0, 0, service.location) }
	report, err = service.Report(ctx, cohort)
	require.NoError(t, err)
	assert.Equal(t, 2, report.D7Eligible, "day 7 ended at midnight Vietnam time")
	assert.Equal(t, 1, report.D7Retained)

	everyone, err := service.Report(ctx, Cohort{From: &signup})
	require.NoError(t, err)
	assert.GreaterOrEqual(t, everyone.Signups, 3, "an open end should include later sign-ups")
}

func TestRecordActivity(t *testing.T) {
	ctx := t.Context()
	pool := testPool(t)
	service, err := NewService(NewPostgresRepo(pool))
	require.NoError(t, err)
	user := createUser(t, pool, day(2020, 3, 1), "customer")
	active := func() []time.Time {
		t.Helper()
		var days []time.Time
		rows, err := pool.Query(ctx, "SELECT day FROM user_active_days WHERE user_id = $1 ORDER BY day", user)
		require.NoError(t, err)
		for rows.Next() {
			var d time.Time
			require.NoError(t, rows.Scan(&d))
			days = append(days, d)
		}
		require.NoError(t, rows.Err())
		return days
	}

	// 16:59 UTC is 23:59 on 1 March in Vietnam.
	service.now = func() time.Time { return time.Date(2020, 3, 1, 16, 59, 0, 0, time.UTC) }
	service.record(ctx, user)
	exec(t, pool, "DELETE FROM user_active_days WHERE user_id = $1", user)
	service.record(ctx, user)
	assert.Empty(t, active(), "an account should be written once per day per process")

	// 17:01 UTC is 00:01 on 2 March in Vietnam.
	service.now = func() time.Time { return time.Date(2020, 3, 1, 17, 1, 0, 0, time.UTC) }
	service.record(ctx, user)
	assert.Equal(t, []time.Time{day(2020, 3, 2)}, active(), "a new Vietnam day should be recorded")

	service.record(ctx, "00000000-0000-4000-8000-000000000099")
	var missing int
	require.NoError(t, pool.QueryRow(ctx, "SELECT COUNT(*) FROM user_active_days WHERE user_id = '00000000-0000-4000-8000-000000000099'").Scan(&missing))
	assert.Zero(t, missing, "an unknown account should record nothing")
}
