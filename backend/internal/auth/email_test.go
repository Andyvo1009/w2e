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

type recordedEmail struct {
	address string
	code    string
}

func (s *recordedEmail) SendCode(_ context.Context, address, code string) error {
	s.address, s.code = address, code
	return nil
}

func TestEmailSignIn(t *testing.T) {
	databaseURL := os.Getenv("AUTH_TEST_DATABASE_URL")
	if databaseURL == "" {
		t.Skip("set AUTH_TEST_DATABASE_URL to a migrated test database")
	}
	pool, err := pgxpool.New(t.Context(), databaseURL)
	if err != nil {
		t.Fatal(err)
	}
	defer pool.Close()

	sender := &recordedEmail{}
	secret := strings.Repeat("e", 32)
	service := NewService(NewPostgresRepo(pool), secret, "")
	router := chi.NewRouter()
	NewHandler(service, false, NewEmailSignIn(service, sender, secret)).Register(router)

	address := "walk-earn-email-test@example.com"
	defer func() {
		_, err := pool.Exec(context.Background(), "DELETE FROM users WHERE id IN (SELECT user_id FROM auth_identities WHERE provider = 'email' AND provider_user_id = $1)", address)
		if err != nil {
			t.Error(err)
		}
		if _, err := pool.Exec(context.Background(), "DELETE FROM auth_email_codes WHERE email = $1", address); err != nil {
			t.Error(err)
		}
	}()

	call := func(path, code, token string, expected int) *httptest.ResponseRecorder {
		t.Helper()
		body, err := json.Marshal(emailCodeRequest{Email: address, Code: code})
		if err != nil {
			t.Fatal(err)
		}
		method := http.MethodPost
		if path == "/me" {
			method = http.MethodGet
		}
		req := httptest.NewRequest(method, path, strings.NewReader(string(body)))
		if token != "" {
			req.Header.Set("Authorization", "Bearer "+token)
		}
		res := httptest.NewRecorder()
		router.ServeHTTP(res, req)
		if res.Code != expected {
			t.Fatalf("%s status %d, want %d", path, res.Code, expected)
		}
		return res
	}
	call("/auth/email/code", "", "", http.StatusNoContent)
	if sender.address != address || len(sender.code) != 8 {
		t.Fatal("expected an eight-digit code sent to the supplied address")
	}
	call("/auth/email/code", "", "", http.StatusTooManyRequests)
	result := call("/auth/email/verify", sender.code, "", http.StatusOK)
	var session Session
	if err := json.NewDecoder(result.Body).Decode(&session); err != nil || session.User.Email != address || session.RefreshToken == "" {
		t.Fatal("expected a session for the verified email")
	}
	call("/auth/email/verify", sender.code, "", http.StatusUnauthorized)
	call("/me", "", session.AccessToken, http.StatusOK)

	if _, err := pool.Exec(t.Context(), "UPDATE auth_email_codes SET next_send_at = NOW() WHERE email = $1", address); err != nil {
		t.Fatal(err)
	}
	call("/auth/email/code", "", "", http.StatusNoContent)
	wrong := "00000000"
	if wrong == sender.code {
		wrong = "11111111"
	}
	for range 5 {
		call("/auth/email/verify", wrong, "", http.StatusUnauthorized)
	}
	call("/auth/email/verify", sender.code, "", http.StatusUnauthorized)
}
