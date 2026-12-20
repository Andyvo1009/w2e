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

	next := decodeSession(call(http.MethodPost, "/auth/refresh", refreshBody(session.RefreshToken), "", http.StatusOK))
	if next.RefreshToken == session.RefreshToken {
		t.Fatal("refresh must rotate the token")
	}
	call(http.MethodPost, "/auth/refresh", refreshBody(session.RefreshToken), "", http.StatusUnauthorized)
	call(http.MethodPost, "/auth/logout", refreshBody(next.RefreshToken), "", http.StatusNoContent)
	call(http.MethodGet, "/me", "", next.AccessToken, http.StatusUnauthorized)
	call(http.MethodPost, "/auth/refresh", refreshBody(next.RefreshToken), "", http.StatusUnauthorized)
	call(http.MethodGet, "/me", "", again.AccessToken, http.StatusOK)
}
