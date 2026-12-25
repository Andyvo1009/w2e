package server

import (
	"context"
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"testing"
	"time"

	"github.com/Andyvo1009/w2e/backend/internal/activity"
	"github.com/Andyvo1009/w2e/backend/internal/admin"
	authhandler "github.com/Andyvo1009/w2e/backend/internal/auth/handler"
	authrepo "github.com/Andyvo1009/w2e/backend/internal/auth/repository"
	authservice "github.com/Andyvo1009/w2e/backend/internal/auth/service"
	"github.com/Andyvo1009/w2e/backend/internal/challenge"
	"github.com/Andyvo1009/w2e/backend/internal/legal"
	"github.com/Andyvo1009/w2e/backend/internal/recording"
	"github.com/Andyvo1009/w2e/backend/internal/voucher"
	"github.com/Andyvo1009/w2e/backend/internal/wallet"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestLinkingIsLimitedPerUser(t *testing.T) {
	databaseURL := os.Getenv("AUTH_TEST_DATABASE_URL")
	if databaseURL == "" {
		t.Skip("set AUTH_TEST_DATABASE_URL to a migrated test database")
	}
	pool, err := pgxpool.New(t.Context(), databaseURL)
	require.NoError(t, err)
	t.Cleanup(pool.Close)

	secret := strings.Repeat("t", 32)
	auth := authservice.New(authrepo.New(pool), secret, func(context.Context, string) (authservice.GoogleIdentity, error) {
		return authservice.GoogleIdentity{}, authservice.ErrInvalidIdentity
	})
	adminHandler, err := admin.NewHandler(admin.Services{}, "")
	require.NoError(t, err)
	legalHandler, err := legal.NewHandler("")
	require.NoError(t, err)
	// Only the auth routes are called.
	router := NewRouter(legalHandler, authhandler.New(auth, true, nil, nil), activity.NewHandler(nil), wallet.NewHandler(nil, nil), voucher.NewHandler(nil), adminHandler, nil, recording.NewHandler(nil), challenge.NewHandler(nil))

	link := func(token string) int {
		req := httptest.NewRequest(http.MethodPost, "/api/v1/me/sign-in-methods/google", strings.NewReader(`{"id_token":"forged"}`))
		if token != "" {
			req.Header.Set("Authorization", "Bearer "+token)
		}
		res := httptest.NewRecorder()
		router.ServeHTTP(res, req)
		return res.Code
	}
	signIn := func() string {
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
		token, err := authservice.NewTokenManager(secret, time.Minute).Issue(userID, sessionID)
		require.NoError(t, err)
		return token
	}

	assert.Equal(t, http.StatusUnauthorized, link(""))
	busy := signIn()
	for range 10 {
		require.Equal(t, http.StatusBadRequest, link(busy))
	}
	assert.Equal(t, http.StatusTooManyRequests, link(busy))
	assert.Equal(t, http.StatusBadRequest, link(signIn()), "the limit is separate for each user")
}
