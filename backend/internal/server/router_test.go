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
	"github.com/Andyvo1009/w2e/backend/internal/auth"
	"github.com/jackc/pgx/v5/pgxpool"
)

func TestStepSyncRequiresSessionAndSavesOwnSteps(t *testing.T) {
	databaseURL := os.Getenv("AUTH_TEST_DATABASE_URL")
	if databaseURL == "" {
		t.Skip("set AUTH_TEST_DATABASE_URL to a migrated test database")
	}
	pool, err := pgxpool.New(t.Context(), databaseURL)
	if err != nil {
		t.Fatal(err)
	}
	defer pool.Close()

	secret := strings.Repeat("t", 32)
	tokens := auth.NewTokenManager(secret, time.Minute)
	signIn := func(name string) string {
		t.Helper()
		var userID, sessionID string
		if err := pool.QueryRow(t.Context(), "INSERT INTO users (id) VALUES (gen_random_uuid()) RETURNING id::text").Scan(&userID); err != nil {
			t.Fatal(err)
		}
		t.Cleanup(func() {
			cleanup, err := pgxpool.New(context.Background(), databaseURL)
			if err != nil {
				t.Error(err)
				return
			}
			defer cleanup.Close()
			if _, err := cleanup.Exec(context.Background(), "DELETE FROM users WHERE id = $1", userID); err != nil {
				t.Error(err)
			}
		})
		err := pool.QueryRow(t.Context(), `
			INSERT INTO auth_sessions (id, user_id, refresh_hash, expires_at)
			VALUES (gen_random_uuid(), $1, $2, NOW() + INTERVAL '1 hour') RETURNING id::text
		`, userID, []byte(name+userID)).Scan(&sessionID)
		if err != nil {
			t.Fatal(err)
		}
		token, err := tokens.Issue(userID, sessionID)
		if err != nil {
			t.Fatal(err)
		}
		return token
	}

	activityService, err := activity.NewService(activity.NewPostgresRepo(pool))
	if err != nil {
		t.Fatal(err)
	}
	authService := auth.NewService(auth.NewPostgresRepo(pool), secret, "test-client")
	router := NewRouter(auth.NewHandler(authService, true, nil), activity.NewHandler(activityService))
	call := func(method, path, body, token string, status int) *httptest.ResponseRecorder {
		t.Helper()
		request := httptest.NewRequest(method, path, strings.NewReader(body))
		if token != "" {
			request.Header.Set("Authorization", "Bearer "+token)
		}
		response := httptest.NewRecorder()
		router.ServeHTTP(response, request)
		if response.Code != status {
			t.Fatalf("%s %s returned %d, want %d: %s", method, path, response.Code, status, response.Body)
		}
		return response
	}
	dashboardSteps := func(token string) *int32 {
		t.Helper()
		var dashboard struct {
			Steps *int32 `json:"steps"`
		}
		response := call(http.MethodGet, "/api/v1/dashboard", "", token, http.StatusOK)
		if err := json.NewDecoder(response.Body).Decode(&dashboard); err != nil {
			t.Fatal(err)
		}
		return dashboard.Steps
	}

	vietnam, err := time.LoadLocation("Asia/Ho_Chi_Minh")
	if err != nil {
		t.Fatal(err)
	}
	now := time.Now().In(vietnam)
	body := fmt.Sprintf(
		`{"source":"healthkit","device_id":"11111111-1111-4111-8111-111111111111","days":[{"date":%q,"steps":6420,"observed_at":%q}]}`,
		now.Format(time.DateOnly), now.Format(time.RFC3339Nano),
	)

	call(http.MethodPost, "/api/v1/health/sync", body, "", http.StatusUnauthorized)
	call(http.MethodGet, "/api/v1/dashboard", "", "", http.StatusUnauthorized)

	walker, other := signIn("walker"), signIn("other")
	if steps := dashboardSteps(walker); steps != nil {
		t.Fatalf("dashboard before the first sync has %d steps, want null", *steps)
	}
	first := call(http.MethodPost, "/api/v1/health/sync", body, walker, http.StatusOK).Body.String()
	if again := call(http.MethodPost, "/api/v1/health/sync", body, walker, http.StatusOK).Body.String(); again != first {
		t.Fatalf("a replay returned %s, want the original %s", again, first)
	}
	if steps := dashboardSteps(walker); steps == nil || *steps != 6420 {
		t.Fatalf("dashboard returned %v, want 6420", steps)
	}
	if steps := dashboardSteps(other); steps != nil {
		t.Fatalf("another user sees %d steps", *steps)
	}
}
