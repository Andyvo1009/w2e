package auth

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"testing"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

func TestSessionLifecycle(t *testing.T) {
	databaseURL := os.Getenv("AUTH_TEST_DATABASE_URL")
	if databaseURL == "" {
		t.Skip("set AUTH_TEST_DATABASE_URL to a migrated test database")
	}

	pool, err := pgxpool.New(t.Context(), databaseURL)
	if err != nil {
		t.Fatal(err)
	}
	defer pool.Close()

	service := NewService(NewPostgresRepo(pool), strings.Repeat("t", 32), "test-client")
	subject := "test-" + t.Name()
	var testUserID string
	t.Cleanup(func() {
		if testUserID == "" {
			return
		}
		cleanupPool, err := pgxpool.New(context.Background(), databaseURL)
		if err != nil {
			t.Error(err)
			return
		}
		defer cleanupPool.Close()
		if _, err := cleanupPool.Exec(context.Background(), "DELETE FROM users WHERE id = $1", testUserID); err != nil {
			t.Error(err)
		}
	})
	service.verify = func(_ context.Context, token string) (identity, error) {
		if token != "test-identity" {
			return identity{}, ErrInvalidIdentity
		}
		return identity{subject: subject, email: "test@example.com", name: "Test User"}, nil
	}
	router := chi.NewRouter()
	NewHandler(service, true, nil).Register(router)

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
	decodeSession := func(response *httptest.ResponseRecorder) Session {
		t.Helper()
		var session Session
		if err := json.NewDecoder(response.Body).Decode(&session); err != nil {
			t.Fatal(err)
		}
		return session
	}
	refreshBody := func(token string) string {
		body, err := json.Marshal(refreshRequest{RefreshToken: token})
		if err != nil {
			t.Fatal(err)
		}
		return string(body)
	}

	call(http.MethodGet, "/me", "", "", http.StatusUnauthorized)
	call(http.MethodPut, "/me", `{"full_name":"Test","daily_step_goal":6500}`, "", http.StatusUnauthorized)
	call(http.MethodPost, "/auth/google", `{"id_token":"invalid"}`, "", http.StatusUnauthorized)
	session := decodeSession(call(http.MethodPost, "/auth/google", `{"id_token":"test-identity"}`, "", http.StatusOK))
	testUserID = session.User.ID
	again := decodeSession(call(http.MethodPost, "/auth/google", `{"id_token":"test-identity"}`, "", http.StatusOK))
	if session.User.ID == "" || session.User.ID != again.User.ID || session.RefreshToken == again.RefreshToken {
		t.Fatal("repeat sign-in must reuse the identity and issue a separate session")
	}
	response := call(http.MethodGet, "/me", "", session.AccessToken, http.StatusOK)
	var user User
	if err := json.NewDecoder(response.Body).Decode(&user); err != nil || user.ID != testUserID {
		t.Fatalf("/me did not return the authenticated user: %v", err)
	}
	if user.DailyStepGoal != nil {
		t.Fatal("new users must start without a step goal")
	}

	for _, body := range []string{
		`{"full_name":"Test","daily_step_goal":0}`,
		`{"full_name":"Test","daily_step_goal":1.5}`,
		`{"full_name":"Test","daily_step_goal":2147483648}`,
		`{"id":"another-user","full_name":"Test","daily_step_goal":6500}`,
		`{"email":"other@example.com","full_name":"Test","daily_step_goal":6500}`,
		`{"daily_step_goal":6500}`,
	} {
		call(http.MethodPut, "/me", body, session.AccessToken, http.StatusBadRequest)
	}
	response = call(http.MethodPut, "/me", `{"full_name":"  An Nguyễn  ","daily_step_goal":6500}`, session.AccessToken, http.StatusOK)
	if err := json.NewDecoder(response.Body).Decode(&user); err != nil ||
		user.ID != testUserID || user.Email != "test@example.com" || user.FullName != "An Nguyễn" ||
		user.DailyStepGoal == nil || *user.DailyStepGoal != 6500 {
		t.Fatalf("profile update did not return the saved profile: %+v, %v", user, err)
	}
	response = call(http.MethodGet, "/me", "", again.AccessToken, http.StatusOK)
	if err := json.NewDecoder(response.Body).Decode(&user); err != nil || user.DailyStepGoal == nil || *user.DailyStepGoal != 6500 {
		t.Fatalf("other sessions should read the saved goal: %+v, %v", user, err)
	}

	next := decodeSession(call(http.MethodPost, "/auth/refresh", refreshBody(session.RefreshToken), "", http.StatusOK))
	if next.RefreshToken == session.RefreshToken {
		t.Fatal("refresh must rotate the token")
	}
	if next.User.DailyStepGoal == nil || *next.User.DailyStepGoal != 6500 {
		t.Fatal("refreshed sessions should include the saved step goal")
	}
	call(http.MethodPost, "/auth/refresh", refreshBody(session.RefreshToken), "", http.StatusUnauthorized)
	call(http.MethodPost, "/auth/logout", refreshBody(next.RefreshToken), "", http.StatusNoContent)
	call(http.MethodGet, "/me", "", next.AccessToken, http.StatusUnauthorized)
	call(http.MethodPost, "/auth/refresh", refreshBody(next.RefreshToken), "", http.StatusUnauthorized)
	call(http.MethodGet, "/me", "", again.AccessToken, http.StatusOK)
	response = call(http.MethodPut, "/me", `{"full_name":"","daily_step_goal":null}`, again.AccessToken, http.StatusOK)
	if err := json.NewDecoder(response.Body).Decode(&user); err != nil || user.FullName != "" || user.DailyStepGoal != nil {
		t.Fatalf("profile fields should be clearable: %+v, %v", user, err)
	}
}
