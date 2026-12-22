package handler

import (
	"bytes"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/Andyvo1009/w2e/backend/internal/auth/repository"
	"github.com/Andyvo1009/w2e/backend/internal/auth/service"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestEmailPasswordLifecycle(t *testing.T) {
	pool := testPool(t)
	const address = "password-lifecycle@example.com"
	const newAddress = "password-first-setup@example.com"
	cleanEmailAccount(t, pool, address)
	cleanEmailAccount(t, pool, newAddress)

	secret := strings.Repeat("t", 32)
	repo := repository.New(pool)
	auth := service.New(repo, secret, nil)
	sender := &recordedEmail{}
	router := testRouter(auth, false, service.NewEmailSignIn(auth, sender, secret))
	routerWithoutSMTP := testRouter(auth, false, nil)

	post := func(path string, body map[string]string, status int) *httptest.ResponseRecorder {
		t.Helper()
		return requireStatus(t, router, http.MethodPost, path, jsonBody(t, body), "", status)
	}
	decodeSession := func(res *httptest.ResponseRecorder) service.Session {
		t.Helper()
		require.False(t, bytes.Contains(res.Body.Bytes(), []byte("password_hash")), "session returned internal credential data")
		session := decodeResponse[service.Session](t, res)
		require.NotEmpty(t, session.AccessToken)
		return session
	}

	const loginPath = "/auth/email/password"
	const codePath = "/auth/email/password/code"
	const resetPath = "/auth/email/password/reset"
	const initialPassword = "Đường mòn ven sông yên tĩnh"
	const nextPassword = "Bước chân quanh khu phố"
	emailBody := map[string]string{"email": address}

	post("/auth/email/code", emailBody, http.StatusNoContent)
	legacy := decodeSession(post("/auth/email/verify", map[string]string{"email": address, "code": sender.code}, http.StatusOK))
	_, hash, err := repo.EmailPassword(t.Context(), address)
	require.NoError(t, err)
	assert.Nil(t, hash, "legacy email users should have a nullable password")
	post(loginPath, map[string]string{"email": address, "password": initialPassword}, http.StatusUnauthorized)

	clearEmailCooldown(t, pool, address)
	post(codePath, emailBody, http.StatusNoContent)
	code := sender.code
	post("/auth/email/verify", map[string]string{"email": address, "code": code}, http.StatusUnauthorized)
	post(resetPath, map[string]string{"email": address, "code": code, "password": "too short"}, http.StatusBadRequest)
	post(resetPath, map[string]string{"email": address, "code": code, "password": initialPassword}, http.StatusNoContent)
	post(resetPath, map[string]string{"email": address, "code": code, "password": nextPassword}, http.StatusUnauthorized)
	requireStatus(t, router, http.MethodGet, "/me", "", legacy.AccessToken, http.StatusUnauthorized)

	body := jsonBody(t, map[string]string{"email": strings.ToUpper(address), "password": initialPassword})
	loggedIn := decodeSession(requireStatus(t, routerWithoutSMTP, http.MethodPost, loginPath, body, "", http.StatusOK))
	assert.Equal(t, legacy.User.ID, loggedIn.User.ID, "password setup should preserve the legacy account")
	_, hash, err = repo.EmailPassword(t.Context(), address)
	require.NoError(t, err)
	require.NotNil(t, hash)
	assert.True(t, strings.HasPrefix(*hash, "$argon2id$v=19$m=19456,t=2,p=1$"), "expected an encoded Argon2id hash in PostgreSQL")
	assert.False(t, strings.Contains(*hash, initialPassword), "the stored hash should not contain the password")

	clearEmailCooldown(t, pool, address)
	post("/auth/email/code", emailBody, http.StatusNoContent)
	post("/auth/email/verify", map[string]string{"email": address, "code": sender.code}, http.StatusUnauthorized)

	clearEmailCooldown(t, pool, address)
	post(codePath, emailBody, http.StatusNoContent)
	wrongCode := "00000000"
	if sender.code == wrongCode {
		wrongCode = "11111111"
	}
	post(resetPath, map[string]string{"email": address, "code": wrongCode, "password": nextPassword}, http.StatusUnauthorized)
	post(resetPath, map[string]string{"email": address, "code": sender.code, "password": nextPassword}, http.StatusNoContent)
	requireStatus(t, router, http.MethodGet, "/me", "", loggedIn.AccessToken, http.StatusUnauthorized)
	post("/auth/refresh", map[string]string{"refresh_token": loggedIn.RefreshToken}, http.StatusUnauthorized)
	post(loginPath, map[string]string{"email": address, "password": initialPassword}, http.StatusUnauthorized)
	post(loginPath, map[string]string{"email": address, "password": nextPassword}, http.StatusOK)

	post(codePath, map[string]string{"email": newAddress}, http.StatusNoContent)
	post(resetPath, map[string]string{"email": newAddress, "code": sender.code, "password": nextPassword}, http.StatusNoContent)
	firstSession := decodeSession(post(loginPath, map[string]string{"email": newAddress, "password": nextPassword}, http.StatusOK))
	assert.Equal(t, newAddress, firstSession.User.Email, "verified first-time setup should create the email account")
	_, newHash, err := repo.EmailPassword(t.Context(), newAddress)
	_, resetHash, resetErr := repo.EmailPassword(t.Context(), address)
	require.NoError(t, err)
	require.NoError(t, resetErr)
	require.NotNil(t, newHash)
	require.NotNil(t, resetHash)
	assert.True(t, *newHash != *resetHash, "two accounts with the same password must have different stored hashes")
	wrongPassword := map[string]string{"email": newAddress, "password": "A different password entirely"}
	rightPassword := map[string]string{"email": newAddress, "password": nextPassword}
	for range 9 {
		post(loginPath, wrongPassword, http.StatusUnauthorized)
	}
	// The tenth attempt in the window succeeds and clears the count.
	post(loginPath, rightPassword, http.StatusOK)
	for range 10 {
		post(loginPath, wrongPassword, http.StatusUnauthorized)
	}
	post(loginPath, wrongPassword, http.StatusTooManyRequests)
	post(loginPath, rightPassword, http.StatusTooManyRequests)
}

func TestPasswordResetClaimsCodeAfterHashing(t *testing.T) {
	ctx := t.Context()
	pool := testPool(t)
	repo := repository.New(pool)
	const address = "password-claim@example.com"
	const storedHash = "$argon2id$v=19$m=19456,t=2,p=1$test$test"
	cleanEmailAccount(t, pool, address)
	codeHash := []byte("accepted code hash")
	saveCode := func() {
		t.Helper()
		_, err := pool.Exec(ctx, "DELETE FROM auth_email_codes WHERE email = $1", address)
		require.NoError(t, err)
		require.NoError(t, repo.SaveEmailCode(ctx, address, service.EmailPasswordCode, codeHash, time.Minute, time.Minute))
	}

	interruptions := []struct {
		name string
		sql  string
	}{
		{"account deletion removed the code", "DELETE FROM auth_email_codes WHERE email = $1"},
		{"a new code replaced it", "UPDATE auth_email_codes SET code_hash = 'replacement', attempts_remaining = 5 WHERE email = $1"},
	}
	for _, interruption := range interruptions {
		t.Run(interruption.name, func(t *testing.T) {
			saveCode()
			err := repo.SetEmailPassword(ctx, address, codeHash, func() (string, error) {
				_, err := pool.Exec(ctx, interruption.sql, address)
				return storedHash, err
			})
			require.ErrorIs(t, err, service.ErrInvalidCode)
			user, hash, err := repo.EmailPassword(ctx, address)
			require.NoError(t, err)
			assert.Empty(t, user.ID, "an interrupted reset must not create an account")
			assert.Nil(t, hash)
		})
	}

	saveCode()
	hashed := func() (string, error) { return storedHash, nil }
	require.NoError(t, repo.SetEmailPassword(ctx, address, codeHash, hashed))
	_, hash, err := repo.EmailPassword(ctx, address)
	require.NoError(t, err)
	require.NotNil(t, hash)
	assert.Equal(t, storedHash, *hash)
	require.ErrorIs(t, repo.SetEmailPassword(ctx, address, codeHash, hashed), service.ErrInvalidCode, "an accepted code is single-use")
}
