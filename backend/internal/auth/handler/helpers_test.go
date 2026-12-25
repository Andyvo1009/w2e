package handler

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"testing"

	"github.com/Andyvo1009/w2e/backend/internal/auth/service"
	"github.com/go-chi/chi/v5"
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

func testRouter(auth *service.Service, google bool, email *service.EmailSignIn) http.Handler {
	router := chi.NewRouter()
	registerTest(router, New(auth, google, email, nil))
	return router
}

func testAppleRouter(auth *service.Service, apple *service.AppleSignIn) http.Handler {
	router := chi.NewRouter()
	registerTest(router, New(auth, false, nil, apple))
	return router
}

func registerTest(router chi.Router, h *Handler) {
	h.Register(router)
	h.RegisterLinking(router.With(h.RequireAuth))
}

func sendRequest(router http.Handler, method, path, body, token string) *httptest.ResponseRecorder {
	req := httptest.NewRequest(method, path, strings.NewReader(body))
	if body != "" {
		req.Header.Set("Content-Type", "application/json")
	}
	if token != "" {
		req.Header.Set("Authorization", "Bearer "+token)
	}
	res := httptest.NewRecorder()
	router.ServeHTTP(res, req)
	return res
}

func requireStatus(t *testing.T, router http.Handler, method, path, body, token string, status int) *httptest.ResponseRecorder {
	t.Helper()
	res := sendRequest(router, method, path, body, token)
	require.Equalf(t, status, res.Code, "%s %s", method, path)
	return res
}

func jsonBody(t *testing.T, value any) string {
	t.Helper()
	body, err := json.Marshal(value)
	require.NoError(t, err)
	return string(body)
}

func decodeResponse[T any](t *testing.T, res *httptest.ResponseRecorder) T {
	t.Helper()
	var result T
	require.NoError(t, json.NewDecoder(res.Body).Decode(&result))
	return result
}

func clearEmailCooldown(t *testing.T, pool *pgxpool.Pool, address string) {
	t.Helper()
	_, err := pool.Exec(t.Context(), "UPDATE auth_email_codes SET next_send_at = NOW() WHERE email = $1", address)
	require.NoError(t, err)
}

func cleanEmailAccount(t *testing.T, pool *pgxpool.Pool, address string) {
	t.Helper()
	t.Cleanup(func() {
		ctx := context.Background()
		_, err := pool.Exec(ctx, "DELETE FROM users WHERE id IN (SELECT user_id FROM auth_identities WHERE provider = 'email' AND provider_user_id = $1)", address)
		assert.NoError(t, err)
		_, err = pool.Exec(ctx, "DELETE FROM auth_email_codes WHERE email = $1", address)
		assert.NoError(t, err)
		_, err = pool.Exec(ctx, "DELETE FROM auth_password_attempts WHERE email_hash = $1", service.PasswordAttemptKey(address))
		assert.NoError(t, err)
	})
}

type recordedEmail struct {
	address string
	code    string
}

func (s *recordedEmail) SendCode(_ context.Context, address, code string) error {
	s.address, s.code = address, code
	return nil
}
