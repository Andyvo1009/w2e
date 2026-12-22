package handler

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/Andyvo1009/w2e/backend/internal/auth/repository"
	"github.com/Andyvo1009/w2e/backend/internal/auth/service"
	"github.com/stretchr/testify/require"
)

func TestEmailSignIn(t *testing.T) {
	pool := testPool(t)
	const address = "walk-earn-email-test@example.com"
	cleanEmailAccount(t, pool, address)

	sender := &recordedEmail{}
	secret := strings.Repeat("e", 32)
	auth := service.New(repository.New(pool), secret, nil)
	router := testRouter(auth, false, service.NewEmailSignIn(auth, sender, secret))

	post := func(path, code string, status int) *httptest.ResponseRecorder {
		t.Helper()
		body := jsonBody(t, emailCodeRequest{Email: address, Code: code})
		return requireStatus(t, router, http.MethodPost, path, body, "", status)
	}
	post("/auth/email/code", "", http.StatusNoContent)
	require.Equal(t, address, sender.address)
	require.Len(t, sender.code, 8)
	post("/auth/email/code", "", http.StatusTooManyRequests)

	session := decodeResponse[service.Session](t, post("/auth/email/verify", sender.code, http.StatusOK))
	require.Equal(t, address, session.User.Email)
	require.NotEmpty(t, session.RefreshToken)
	post("/auth/email/verify", sender.code, http.StatusUnauthorized)
	requireStatus(t, router, http.MethodGet, "/me", "", session.AccessToken, http.StatusOK)

	clearEmailCooldown(t, pool, address)
	post("/auth/email/code", "", http.StatusNoContent)
	wrong := "00000000"
	if wrong == sender.code {
		wrong = "11111111"
	}
	for range 5 {
		post("/auth/email/verify", wrong, http.StatusUnauthorized)
	}
	post("/auth/email/verify", sender.code, http.StatusUnauthorized)
}
