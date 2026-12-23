package server

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"testing"
	"time"

	"github.com/Andyvo1009/w2e/backend/internal/activity"
	authhandler "github.com/Andyvo1009/w2e/backend/internal/auth/handler"
	authrepo "github.com/Andyvo1009/w2e/backend/internal/auth/repository"
	authservice "github.com/Andyvo1009/w2e/backend/internal/auth/service"
	"github.com/Andyvo1009/w2e/backend/internal/earning"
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
		return token
	}

	authService := authservice.New(authrepo.New(pool), secret, nil)
	walletService := wallet.NewService(wallet.NewPostgresRepo(pool))
	activityService, err := activity.NewService(activity.NewPostgresRepo(pool), authService, earning.NewService(earning.NewPostgresRepo(pool), walletService))
	require.NoError(t, err)
	router := NewRouter(authhandler.New(authService, false, nil), activity.NewHandler(activityService), wallet.NewHandler(walletService))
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
	call(http.MethodGet, "/api/v1/wallet", "", "", http.StatusUnauthorized)

	walker, other := signIn(), signIn()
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
	assert.Equal(t, day{}, dashboard(other), "users should not see each other's steps or points")
	assert.Zero(t, balance(other), "users should not see each other's balance")

	call(http.MethodPut, consentPath, `{"granted":false}`, walker, http.StatusOK)
	call(http.MethodPost, "/api/v1/health/sync", body, walker, http.StatusForbidden)
	requireDay(dashboard(walker), 6420, 64) // withdrawing consent keeps stored steps and points
	assert.EqualValues(t, 64, balance(walker))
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
	activityService, err := activity.NewService(activity.NewPostgresRepo(pool), authService, earning.NewService(earning.NewPostgresRepo(pool), walletService))
	require.NoError(t, err)
	router := NewRouter(authhandler.New(authService, false, nil), activity.NewHandler(activityService), wallet.NewHandler(walletService))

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

	setRole("operator")
	profile := get("/api/v1/me", token)
	require.Equal(t, http.StatusOK, profile.Code)
	assert.NotContains(t, profile.Body.String(), "role", "the customer profile should not expose the role")
}
