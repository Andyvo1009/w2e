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
	activityService, err := activity.NewService(activity.NewPostgresRepo(pool), authService)
	require.NoError(t, err)
	router := NewRouter(authhandler.New(authService, false, nil), activity.NewHandler(activityService))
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
	dashboardSteps := func(token string) *int32 {
		t.Helper()
		var dashboard struct {
			Steps *int32 `json:"steps"`
		}
		require.NoError(t, json.Unmarshal([]byte(call(http.MethodGet, "/api/v1/dashboard", "", token, http.StatusOK)), &dashboard))
		return dashboard.Steps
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

	walker, other := signIn(), signIn()
	assert.Nil(t, dashboardSteps(walker), "the dashboard should have no steps before the first sync")
	const consentPath = "/api/v1/me/health-consent"
	call(http.MethodPost, "/api/v1/health/sync", body, walker, http.StatusForbidden)
	call(http.MethodPut, consentPath, `{"granted":false}`, walker, http.StatusOK)
	call(http.MethodPost, "/api/v1/health/sync", body, walker, http.StatusForbidden)
	assert.Nil(t, dashboardSteps(walker), "steps sent without consent should not be stored")

	call(http.MethodPut, consentPath, `{"granted":true,"policy_version":1}`, walker, http.StatusOK)
	first := call(http.MethodPost, "/api/v1/health/sync", body, walker, http.StatusOK)
	again := call(http.MethodPost, "/api/v1/health/sync", body, walker, http.StatusOK)
	assert.JSONEq(t, first, again, "a replay should return the original result")

	steps := dashboardSteps(walker)
	require.NotNil(t, steps)
	assert.EqualValues(t, 6420, *steps)
	assert.Nil(t, dashboardSteps(other), "users should not see each other's steps")

	call(http.MethodPut, consentPath, `{"granted":false}`, walker, http.StatusOK)
	call(http.MethodPost, "/api/v1/health/sync", body, walker, http.StatusForbidden)
	steps = dashboardSteps(walker)
	require.NotNil(t, steps, "withdrawing consent should keep the stored total")
	assert.EqualValues(t, 6420, *steps)
}
