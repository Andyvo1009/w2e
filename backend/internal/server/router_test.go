package server

import (
	"context"
	"encoding/json"
	"fmt"
	"maps"
	"net/http"
	"net/http/httptest"
	"os"
	"slices"
	"strings"
	"testing"
	"time"
	"uuid"

	"github.com/Andyvo1009/w2e/backend/internal/activity"
	"github.com/Andyvo1009/w2e/backend/internal/admin"
	"github.com/Andyvo1009/w2e/backend/internal/analytics"
	authhandler "github.com/Andyvo1009/w2e/backend/internal/auth/handler"
	authrepo "github.com/Andyvo1009/w2e/backend/internal/auth/repository"
	authservice "github.com/Andyvo1009/w2e/backend/internal/auth/service"
	"github.com/Andyvo1009/w2e/backend/internal/challenge"
	"github.com/Andyvo1009/w2e/backend/internal/earning"
	"github.com/Andyvo1009/w2e/backend/internal/legal"
	"github.com/Andyvo1009/w2e/backend/internal/recording"
	"github.com/Andyvo1009/w2e/backend/internal/voucher"
	"github.com/Andyvo1009/w2e/backend/internal/wallet"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestStepSyncRequiresSessionAndSavesOwnSteps(t *testing.T) {
	databaseURL := os.Getenv("AUTH_TEST_DATABASE_URL")
	if databaseURL == "" {
		t.Skip("set AUTH_TEST_DATABASE_URL to a migrated test database")
	}
	pool, err := pgxpool.New(t.Context(), databaseURL)
	require.NoError(t, err)
	t.Cleanup(pool.Close)

	secret := strings.Repeat("t", 32)
	tokens := authservice.NewTokenManager(secret, time.Minute)
	users := map[string]string{} // access token to user ID
	signIn := func() string {
		t.Helper()
		var userID, sessionID string
		require.NoError(t, pool.QueryRow(t.Context(), "INSERT INTO users (id) VALUES (gen_random_uuid()) RETURNING id::text").Scan(&userID))
		t.Cleanup(func() {
			_, err := pool.Exec(context.Background(), "DELETE FROM users WHERE id = $1", userID)
			assert.NoError(t, err)
		})
		require.NoError(t, pool.QueryRow(t.Context(), `
			INSERT INTO auth_sessions (id, user_id, refresh_hash, expires_at)
			VALUES (gen_random_uuid(), $1, $2, NOW() + INTERVAL '1 hour') RETURNING id::text
		`, userID, []byte(userID)).Scan(&sessionID))
		token, err := tokens.Issue(userID, sessionID)
		require.NoError(t, err)
		users[token] = userID
		return token
	}

	authService := authservice.New(authrepo.New(pool), secret, nil)
	walletService := wallet.NewService(wallet.NewPostgresRepo(pool))
	challengeService, err := challenge.NewService(challenge.NewPostgresRepo(pool))
	require.NoError(t, err)
	earningService := earning.NewService(earning.NewPostgresRepo(pool), walletService, challengeService)
	activityService, err := activity.NewService(activity.NewPostgresRepo(pool), authService, earningService)
	require.NoError(t, err)
	voucherService := voucher.NewService(voucher.NewPostgresRepo(pool), walletService)
	analyticsService, err := analytics.NewService(analytics.NewPostgresRepo(pool))
	require.NoError(t, err)
	adminHandler := admin.NewHandler(admin.Services{
		Auth: authService, Vouchers: voucherService, Activity: activityService, Wallet: walletService, Earning: earningService, Challenges: challengeService,
		Analytics: analyticsService,
	}, "", nil)
	legalHandler, err := legal.NewHandler("")
	require.NoError(t, err)
	router := NewRouter(legalHandler, authhandler.New(authService, false, nil, nil), activity.NewHandler(activityService), wallet.NewHandler(walletService, earningService), voucher.NewHandler(voucherService), adminHandler, analyticsService, recording.NewHandler(recording.NewService(recording.NewPostgresRepo(pool), nil)), challenge.NewHandler(challengeService))
	call := func(method, path, body, token string, status int) string {
		t.Helper()
		req := httptest.NewRequest(method, path, strings.NewReader(body))
		if token != "" {
			req.Header.Set("Authorization", "Bearer "+token)
		}
		res := httptest.NewRecorder()
		router.ServeHTTP(res, req)
		require.Equalf(t, status, res.Code, "%s %s: %s", method, path, res.Body)
		return res.Body.String()
	}
	type day struct {
		Steps  *int32 `json:"steps"`
		Points *int32 `json:"points"`
	}
	dashboard := func(token string) day {
		t.Helper()
		var today day
		require.NoError(t, json.Unmarshal([]byte(call(http.MethodGet, "/api/v1/dashboard", "", token, http.StatusOK)), &today))
		return today
	}
	requireDay := func(got day, steps, points int32) {
		t.Helper()
		require.NotNil(t, got.Steps)
		require.NotNil(t, got.Points)
		assert.Equal(t, steps, *got.Steps)
		assert.Equal(t, points, *got.Points)
	}

	balance := func(token string) int32 {
		t.Helper()
		var wallet struct {
			Balance *int32 `json:"balance"`
		}
		require.NoError(t, json.Unmarshal([]byte(call(http.MethodGet, "/api/v1/wallet", "", token, http.StatusOK)), &wallet))
		require.NotNil(t, wallet.Balance)
		return *wallet.Balance
	}

	vietnam, err := time.LoadLocation("Asia/Ho_Chi_Minh")
	require.NoError(t, err)
	now := time.Now().In(vietnam)
	body := fmt.Sprintf(
		`{"source":"healthkit","device_id":"11111111-1111-4111-8111-111111111111","days":[{"date":%q,"steps":6420,"observed_at":%q}]}`,
		now.Format(time.DateOnly), now.Format(time.RFC3339Nano),
	)

	call(http.MethodPost, "/api/v1/health/sync", body, "", http.StatusUnauthorized)
	call(http.MethodGet, "/api/v1/dashboard", "", "", http.StatusUnauthorized)
	call(http.MethodGet, "/api/v1/challenge", "", "", http.StatusUnauthorized)
	call(http.MethodGet, "/api/v1/streak", "", "", http.StatusUnauthorized)
	call(http.MethodGet, "/api/v1/wallet", "", "", http.StatusUnauthorized)
	call(http.MethodGet, "/api/v1/vouchers", "", "", http.StatusUnauthorized)
	call(http.MethodGet, "/api/v1/vouchers/00000000-0000-4000-8000-000000000011", "", "", http.StatusUnauthorized)
	call(http.MethodPost, "/api/v1/redemptions", "{}", "", http.StatusUnauthorized)
	call(http.MethodPost, "/api/v1/recordings", "{}", "", http.StatusUnauthorized)
	call(http.MethodGet, "/api/v1/recordings", "", "", http.StatusUnauthorized)
	call(http.MethodGet, "/api/v1/recordings/00000000-0000-4000-8000-000000000011", "", "", http.StatusUnauthorized)
	call(http.MethodDelete, "/api/v1/recordings/00000000-0000-4000-8000-000000000011", "", "", http.StatusUnauthorized)
	call(http.MethodGet, "/api/v1/me/recording-consent", "", "", http.StatusUnauthorized)
	call(http.MethodPut, "/api/v1/me/recording-consent", "{}", "", http.StatusUnauthorized)
	call(http.MethodGet, "/api/v1/redemptions", "", "", http.StatusUnauthorized)
	call(http.MethodGet, "/api/v1/redemptions/00000000-0000-4000-8000-000000000011", "", "", http.StatusUnauthorized)
	call(http.MethodGet, "/api/v1/wallet/transactions", "", "", http.StatusUnauthorized)

	walker, other := signIn(), signIn()
	call(http.MethodGet, "/api/v1/vouchers", "", walker, http.StatusOK)
	assert.JSONEq(t, `{"recordings":[],"next_cursor":null}`, call(http.MethodGet, "/api/v1/recordings", "", walker, http.StatusOK))
	const recordingConsentPath = "/api/v1/me/recording-consent"
	// Older apps still send the kind the user chose.
	recordingBody := fmt.Sprintf(`{"id":%q,"kind":"run","started_at":%q,"ended_at":%q,"active_seconds":50,"points":[]}`,
		uuid.New().String(), now.Add(-2*time.Minute).Format(time.RFC3339Nano), now.Add(-time.Minute).Format(time.RFC3339Nano))
	assert.JSONEq(t, `{"status":"not_set","policy_version":null,"updated_at":null}`, call(http.MethodGet, recordingConsentPath, "", walker, http.StatusOK))
	assert.JSONEq(t, `{"code":"consent_required"}`, call(http.MethodPost, "/api/v1/recordings", recordingBody, walker, http.StatusForbidden))
	assert.JSONEq(t, `{"code":"invalid_request"}`, call(http.MethodPut, recordingConsentPath, `{}`, walker, http.StatusBadRequest))
	assert.JSONEq(t, `{"code":"invalid_consent_version"}`, call(http.MethodPut, recordingConsentPath, `{"granted":true}`, walker, http.StatusBadRequest))
	call(http.MethodPut, recordingConsentPath, `{"granted":true,"policy_version":1}`, walker, http.StatusOK)
	saved := call(http.MethodPost, "/api/v1/recordings", recordingBody, walker, http.StatusOK)
	assert.Contains(t, saved, `"active_seconds":50`)
	assert.Contains(t, saved, `"kind":"walk"`, "the server decides the kind")
	call(http.MethodPost, "/api/v1/recordings", recordingBody, other, http.StatusForbidden)
	var activeToday bool
	require.NoError(t, pool.QueryRow(t.Context(), `
		SELECT EXISTS (SELECT 1 FROM user_active_days WHERE user_id = $1 AND day = (NOW() AT TIME ZONE 'Asia/Ho_Chi_Minh')::date)
	`, users[walker]).Scan(&activeToday))
	assert.True(t, activeToday, "a signed-in request should mark the account active today")
	assert.Equal(t, day{}, dashboard(walker), "the dashboard should have no steps or points before the first sync")
	assert.Zero(t, balance(walker), "a new user should have an empty wallet")
	const consentPath = "/api/v1/me/health-consent"
	call(http.MethodPost, "/api/v1/health/sync", body, walker, http.StatusForbidden)
	call(http.MethodPut, consentPath, `{"granted":false}`, walker, http.StatusOK)
	call(http.MethodPost, "/api/v1/health/sync", body, walker, http.StatusForbidden)
	assert.Equal(t, day{}, dashboard(walker), "steps sent without consent should not be stored or earn points")

	call(http.MethodPut, consentPath, `{"granted":true,"policy_version":1}`, walker, http.StatusOK)
	first := call(http.MethodPost, "/api/v1/health/sync", body, walker, http.StatusOK)
	again := call(http.MethodPost, "/api/v1/health/sync", body, walker, http.StatusOK)
	assert.JSONEq(t, first, again, "a replay should return the original result")
	var synced struct {
		Days []day `json:"days"`
	}
	require.NoError(t, json.Unmarshal([]byte(first), &synced))
	require.Len(t, synced.Days, 1)
	requireDay(synced.Days[0], 6420, 64)

	requireDay(dashboard(walker), 6420, 64)
	assert.EqualValues(t, 64, balance(walker), "a sync and its replay should credit the day's points once")

	streak := func(token string) (current, longest int, done bool, today map[string]any) {
		t.Helper()
		var response struct {
			Current int              `json:"current_streak"`
			Longest int              `json:"longest_streak"`
			Done    bool             `json:"today_done"`
			Days    []map[string]any `json:"days"`
		}
		require.NoError(t, json.Unmarshal([]byte(call(http.MethodGet, "/api/v1/streak", "", token, http.StatusOK)), &response))
		require.Len(t, response.Days, 7)
		return response.Current, response.Longest, response.Done, response.Days[6]
	}
	current, longest, done, today := streak(walker)
	assert.Equal(t, []any{0, 0, false}, []any{current, longest, done}, "6,420 steps are under the default goal")
	assert.Equal(t, map[string]any{"date": now.Format(time.DateOnly), "steps": 6420.0, "goal": 8000.0, "reached": false}, today)
	call(http.MethodPut, "/api/v1/me", `{"full_name":"An","daily_step_goal":6000}`, walker, http.StatusOK)
	current, longest, done, today = streak(walker)
	assert.Equal(t, []any{1, 1, true}, []any{current, longest, done}, "a goal changed today should apply today")
	assert.Equal(t, map[string]any{"date": now.Format(time.DateOnly), "steps": 6420.0, "goal": 6000.0, "reached": true}, today)
	current, _, _, today = streak(other)
	assert.Zero(t, current, "users should not see each other's streak")
	assert.Nil(t, today["steps"])
	assert.Equal(t, day{}, dashboard(other), "users should not see each other's steps or points")
	assert.Zero(t, balance(other), "users should not see each other's balance")

	type history struct {
		Transactions []map[string]any `json:"transactions"`
		NextCursor   *string          `json:"next_cursor"`
	}
	transactions := func(token, query string) history {
		t.Helper()
		var page history
		require.NoError(t, json.Unmarshal([]byte(call(http.MethodGet, "/api/v1/wallet/transactions"+query, "", token, http.StatusOK)), &page))
		return page
	}
	earned := transactions(walker, "")
	require.Len(t, earned.Transactions, 1, "a sync and its replay should appear once")
	assert.Nil(t, earned.NextCursor)
	entry := earned.Transactions[0]
	createdAt, err := time.Parse(time.RFC3339Nano, entry["created_at"].(string))
	require.NoError(t, err)
	assert.WithinDuration(t, time.Now(), createdAt, time.Minute)
	assert.Equal(t, map[string]any{
		"id": entry["id"], "kind": "credit", "reason": "daily_award", "status": "completed",
		"amount": 64.0, "balance_after": 64.0, "day": now.Format(time.DateOnly), "created_at": entry["created_at"],
	}, entry)
	assert.JSONEq(t, `{"transactions":[],"next_cursor":null}`,
		call(http.MethodGet, "/api/v1/wallet/transactions", "", other, http.StatusOK), "users should not see each other's history")

	_, err = walletService.Post(t.Context(), users[walker], wallet.Entry{
		Kind: wallet.KindAdjustment, Amount: -4, Reason: wallet.ReasonAdjustment, Reference: "case-42", IdempotencyKey: "adjust:1",
	})
	require.NoError(t, err)
	newest := transactions(walker, "?limit=1")
	require.Len(t, newest.Transactions, 1)
	assert.Equal(t, "adjustment", newest.Transactions[0]["kind"])
	assert.Nil(t, newest.Transactions[0]["day"])
	assert.NotContains(t, fmt.Sprint(newest.Transactions[0]), "case-42", "internal references should stay private")
	require.NotNil(t, newest.NextCursor)
	older := transactions(walker, "?limit=1&cursor="+*newest.NextCursor)
	assert.Equal(t, earned.Transactions, older.Transactions)
	assert.Nil(t, older.NextCursor)
	assert.Empty(t, transactions(other, "?cursor="+*newest.NextCursor).Transactions, "a cursor should not open another user's history")
	assert.JSONEq(t, `{"code":"invalid_request"}`, call(http.MethodGet, "/api/v1/wallet/transactions?limit=51", "", walker, http.StatusBadRequest))

	call(http.MethodPut, consentPath, `{"granted":false}`, walker, http.StatusOK)
	call(http.MethodPost, "/api/v1/health/sync", body, walker, http.StatusForbidden)
	requireDay(dashboard(walker), 6420, 64) // withdrawing consent keeps stored steps and points
	assert.EqualValues(t, 60, balance(walker))

	campaignID := createVoucher(t, pool, 50, "ROUTER-1")
	redeem := func(key string) string {
		return fmt.Sprintf(`{"voucher_id":%q,"points_price":50,"idempotency_key":"00000000-0000-4000-8000-%s"}`, campaignID, key)
	}
	redeemed := call(http.MethodPost, "/api/v1/redemptions", redeem("000000000001"), walker, http.StatusOK)
	var redemption map[string]any
	require.NoError(t, json.Unmarshal([]byte(redeemed), &redemption))
	assert.Equal(t, "ROUTER-1", redemption["code"])
	assert.Equal(t, campaignID, redemption["voucher_id"])
	assert.JSONEq(t, redeemed, call(http.MethodPost, "/api/v1/redemptions", redeem("000000000001"), walker, http.StatusOK), "a retry should return the original redemption")
	assert.EqualValues(t, 10, balance(walker))
	assert.JSONEq(t, `{"code":"insufficient_points"}`, call(http.MethodPost, "/api/v1/redemptions", redeem("000000000002"), walker, http.StatusConflict))
	spent := transactions(walker, "?limit=1").Transactions[0]
	assert.Equal(t, "redemption", spent["reason"])
	assert.EqualValues(t, -50, spent["amount"])

	var mine struct {
		Redemptions []map[string]any `json:"redemptions"`
		NextCursor  *string          `json:"next_cursor"`
	}
	require.NoError(t, json.Unmarshal([]byte(call(http.MethodGet, "/api/v1/redemptions", "", walker, http.StatusOK)), &mine))
	require.Len(t, mine.Redemptions, 1, "a retried redemption should be listed once")
	assert.Nil(t, mine.NextCursor)
	owned := mine.Redemptions[0]
	assert.Equal(t, redemption["id"], owned["id"])
	assert.Equal(t, "ROUTER-1", owned["code"])
	assert.Equal(t, "active", owned["status"])
	assert.Equal(t, campaignID, owned["voucher"].(map[string]any)["id"])
	detail := call(http.MethodGet, "/api/v1/redemptions/"+redemption["id"].(string), "", walker, http.StatusOK)
	assert.Contains(t, detail, `"code":"ROUTER-1"`)
	assert.JSONEq(t, `{"redemptions":[],"next_cursor":null}`, call(http.MethodGet, "/api/v1/redemptions", "", other, http.StatusOK))
	assert.JSONEq(t, `{"code":"redemption_not_found"}`, call(http.MethodGet, "/api/v1/redemptions/"+redemption["id"].(string), "", other, http.StatusNotFound),
		"users should not see each other's voucher codes")

	held := signIn()
	call(http.MethodPut, consentPath, `{"granted":true,"policy_version":1}`, held, http.StatusOK)
	syncHeld := func(steps int) {
		t.Helper()
		call(http.MethodPost, "/api/v1/health/sync", fmt.Sprintf(
			`{"source":"healthkit","device_id":"22222222-2222-4222-8222-222222222222","days":[{"date":%q,"steps":%d,"observed_at":%q}]}`,
			now.Format(time.DateOnly), steps, time.Now().In(vietnam).Format(time.RFC3339Nano), // a later reading replaces the earlier one
		), held, http.StatusOK)
	}
	// Comparing whole bodies also proves that nothing else about the hold is exposed.
	requireHold := func(balance int, onHold bool, points int) {
		t.Helper()
		assert.JSONEq(t, fmt.Sprintf(`{"balance":%d,"earning_on_hold":%t,"held_points":%d,"rejected_points":0}`, balance, onHold, points),
			call(http.MethodGet, "/api/v1/wallet", "", held, http.StatusOK))
		var today map[string]any
		require.NoError(t, json.Unmarshal([]byte(call(http.MethodGet, "/api/v1/dashboard", "", held, http.StatusOK)), &today))
		assert.Equal(t, onHold, today["earning_on_hold"])
		assert.EqualValues(t, points, today["held_points"])
		assert.ElementsMatch(t, []string{"date", "steps", "points", "synced_at", "earning_on_hold", "held_points"}, slices.Collect(maps.Keys(today)))
	}
	syncHeld(2_000)
	requireHold(20, false, 0)
	require.NoError(t, earningService.SetSuspended(t.Context(), users[held], users[other], true, "Private operator note"))
	requireHold(20, true, 0)
	syncHeld(6_420)
	requireHold(20, true, 44)
	call(http.MethodPost, "/api/v1/redemptions", fmt.Sprintf(
		`{"voucher_id":%q,"points_price":15,"idempotency_key":"00000000-0000-4000-8000-000000000003"}`, createVoucher(t, pool, 15, "ROUTER-2"),
	), held, http.StatusOK)
	requireHold(5, true, 44) // points already in the wallet can still be spent
	require.NoError(t, earningService.SetSuspended(t.Context(), users[held], users[other], false, "Private operator note"))
	requireHold(49, false, 0)
}

// createVoucher adds an active campaign with one code. It removes the redemption
// too, because it cleans up before the users that were created earlier.
func createVoucher(t *testing.T, pool *pgxpool.Pool, price int, code string) string {
	t.Helper()
	var partnerID, campaignID string
	require.NoError(t, pool.QueryRow(t.Context(), "INSERT INTO partners (name) VALUES ('Router partner') RETURNING id::text").Scan(&partnerID))
	t.Cleanup(func() {
		for _, query := range []string{
			"DELETE FROM voucher_redemptions WHERE code_id IN (SELECT c.id FROM voucher_codes c JOIN voucher_campaigns v ON v.id = c.campaign_id WHERE v.partner_id = $1)",
			"DELETE FROM voucher_codes WHERE campaign_id IN (SELECT id FROM voucher_campaigns WHERE partner_id = $1)",
			"DELETE FROM voucher_campaigns WHERE partner_id = $1",
			"DELETE FROM partners WHERE id = $1",
		} {
			_, err := pool.Exec(context.Background(), query, partnerID)
			assert.NoError(t, err)
		}
	})
	require.NoError(t, pool.QueryRow(t.Context(), `
		INSERT INTO voucher_campaigns (partner_id, title, category, points_price, terms, valid_days, active)
		VALUES ($1, 'Router voucher', 'coffee', $2, 'Test terms', 30, TRUE) RETURNING id::text
	`, partnerID, price).Scan(&campaignID))
	_, err := pool.Exec(t.Context(), "INSERT INTO voucher_codes (campaign_id, code) VALUES ($1, $2)", campaignID, code)
	require.NoError(t, err)
	return campaignID
}

func TestAdminRoutesRequireOperator(t *testing.T) {
	databaseURL := os.Getenv("AUTH_TEST_DATABASE_URL")
	if databaseURL == "" {
		t.Skip("set AUTH_TEST_DATABASE_URL to a migrated test database")
	}
	pool, err := pgxpool.New(t.Context(), databaseURL)
	require.NoError(t, err)
	t.Cleanup(pool.Close)

	secret := strings.Repeat("t", 32)
	tokens := authservice.NewTokenManager(secret, time.Minute)
	authService := authservice.New(authrepo.New(pool), secret, nil)
	walletService := wallet.NewService(wallet.NewPostgresRepo(pool))
	challengeService, err := challenge.NewService(challenge.NewPostgresRepo(pool))
	require.NoError(t, err)
	earningService := earning.NewService(earning.NewPostgresRepo(pool), walletService, challengeService)
	activityService, err := activity.NewService(activity.NewPostgresRepo(pool), authService, earningService)
	require.NoError(t, err)
	voucherService := voucher.NewService(voucher.NewPostgresRepo(pool), walletService)
	analyticsService, err := analytics.NewService(analytics.NewPostgresRepo(pool))
	require.NoError(t, err)
	adminHandler := admin.NewHandler(admin.Services{
		Auth: authService, Vouchers: voucherService, Activity: activityService, Wallet: walletService, Earning: earningService, Challenges: challengeService,
		Analytics: analyticsService,
	}, "", nil)
	legalHandler, err := legal.NewHandler("")
	require.NoError(t, err)
	router := NewRouter(legalHandler, authhandler.New(authService, false, nil, nil), activity.NewHandler(activityService), wallet.NewHandler(walletService, earningService), voucher.NewHandler(voucherService), adminHandler, analyticsService, recording.NewHandler(recording.NewService(recording.NewPostgresRepo(pool), nil)), challenge.NewHandler(challengeService))

	var userID, sessionID string
	require.NoError(t, pool.QueryRow(t.Context(),
		"INSERT INTO users (id, email) VALUES (gen_random_uuid(), 'operator@example.com') RETURNING id::text").Scan(&userID))
	t.Cleanup(func() {
		_, err := pool.Exec(context.Background(), "DELETE FROM users WHERE id = $1", userID)
		assert.NoError(t, err)
	})
	require.NoError(t, pool.QueryRow(t.Context(), `
		INSERT INTO auth_sessions (id, user_id, refresh_hash, expires_at)
		VALUES (gen_random_uuid(), $1, $2, NOW() + INTERVAL '1 hour') RETURNING id::text
	`, userID, []byte(userID)).Scan(&sessionID))
	token, err := tokens.Issue(userID, sessionID)
	require.NoError(t, err)
	setRole := func(role string) {
		t.Helper()
		_, err := pool.Exec(t.Context(), "UPDATE users SET role = $2 WHERE id = $1", userID, role)
		require.NoError(t, err)
	}
	get := func(path, token string) *httptest.ResponseRecorder {
		t.Helper()
		req := httptest.NewRequest(http.MethodGet, path, nil)
		if token != "" {
			req.Header.Set("Authorization", "Bearer "+token)
		}
		res := httptest.NewRecorder()
		router.ServeHTTP(res, req)
		return res
	}

	tests := []struct {
		name   string
		role   string
		token  string
		status int
		body   string
	}{
		{"no session", "customer", "", http.StatusUnauthorized, `{"code":"invalid_session"}`},
		{"customer", "customer", token, http.StatusForbidden, `{"code":"forbidden"}`},
		{"operator", "operator", token, http.StatusOK, `{"id":"` + userID + `","email":"operator@example.com","role":"operator"}`},
		{"operator access revoked with the same token", "customer", token, http.StatusForbidden, `{"code":"forbidden"}`},
	}
	for _, test := range tests {
		t.Run(test.name, func(t *testing.T) {
			setRole(test.role)
			res := get("/api/v1/admin/me", test.token)
			assert.Equal(t, test.status, res.Code)
			assert.JSONEq(t, test.body, res.Body.String())
		})
	}

	for _, path := range []string{"/api/v1/admin/step-flags", "/api/v1/admin/step-flags?status=reviewed"} {
		setRole("customer")
		assert.Equal(t, http.StatusForbidden, get(path, token).Code)
		setRole("operator")
		assert.Equal(t, http.StatusOK, get(path, token).Code)
	}

	setRole("operator")
	assert.Equal(t, http.StatusUnauthorized, get("/api/v1/admin/campaigns", token).Code, "the dashboard's endpoints should only accept its cookie")
	profile := get("/api/v1/me", token)
	require.Equal(t, http.StatusOK, profile.Code)
	assert.NotContains(t, profile.Body.String(), "role", "the customer profile should not expose the role")
}
