package handler

import (
	"context"
	"crypto/rand"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/Andyvo1009/w2e/backend/internal/auth/repository"
	"github.com/Andyvo1009/w2e/backend/internal/auth/service"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestHealthConsentAndAccountDeletion(t *testing.T) {
	ctx := t.Context()
	pool := testPool(t)
	address := "account-" + strings.ToLower(rand.Text()) + "@example.com"
	cleanEmailAccount(t, pool, address)
	t.Cleanup(func() {
		_, err := pool.Exec(context.Background(), "DELETE FROM users WHERE id IN (SELECT user_id FROM auth_identities WHERE provider = 'google' AND provider_user_id = $1)", address)
		assert.NoError(t, err)
	})

	secret := strings.Repeat("t", 32)
	repo := repository.New(pool)
	auth := service.New(repo, secret, func(context.Context, string) (service.GoogleIdentity, error) {
		return service.GoogleIdentity{Subject: address, Email: address, Name: "Test Account"}, nil
	})
	sender := &recordedEmail{}
	emailSignIn := service.NewEmailSignIn(auth, sender, secret)
	createEmailSession := func() service.Session {
		t.Helper()
		require.NoError(t, emailSignIn.RequestCode(ctx, address))
		session, err := emailSignIn.Verify(ctx, address, sender.code)
		require.NoError(t, err)
		clearEmailCooldown(t, pool, address)
		return session
	}
	first := createEmailSession()
	second := createEmailSession()
	other, err := auth.SignIn(ctx, "test-identity")
	require.NoError(t, err)
	require.NoError(t, emailSignIn.RequestPasswordCode(ctx, address))
	require.NoError(t, repo.RecordPasswordAttempt(ctx, service.PasswordAttemptKey(address)))

	router := testRouter(auth, false, nil)
	call := func(method, path, body, token string, status int) *httptest.ResponseRecorder {
		t.Helper()
		return requireStatus(t, router, method, path, body, token, status)
	}
	const consentPath = "/me/health-consent"
	consent := func(method, body, token, want string) service.HealthConsent {
		t.Helper()
		result := decodeResponse[service.HealthConsent](t, call(method, consentPath, body, token, http.StatusOK))
		require.Equal(t, want, result.Status)
		return result
	}

	call(http.MethodGet, consentPath, "", "", http.StatusUnauthorized)
	call(http.MethodPut, consentPath, `{"granted":false}`, "", http.StatusUnauthorized)
	call(http.MethodDelete, "/me", "", "", http.StatusUnauthorized)
	initial := consent(http.MethodGet, "", first.AccessToken, "not_set")
	assert.Nil(t, initial.UpdatedAt)
	assert.Nil(t, initial.PolicyVersion)
	for _, body := range []string{
		`{}`, `{"granted":null}`, `{"granted":"true"}`, `{"granted":true}`,
		`{"granted":true,"policy_version":2}`, `{"granted":false,"user_id":"someone-else"}`,
	} {
		call(http.MethodPut, consentPath, body, first.AccessToken, http.StatusBadRequest)
	}
	const decline = `{"granted":false}`
	denied := consent(http.MethodPut, decline, first.AccessToken, "denied")
	assert.NotNil(t, denied.UpdatedAt)
	assert.Nil(t, denied.PolicyVersion)

	const grant = `{"granted":true,"policy_version":1}`
	granted := consent(http.MethodPut, grant, first.AccessToken, "granted")
	require.NotNil(t, granted.UpdatedAt)
	version := 1
	assert.Equal(t, &version, granted.PolicyVersion)
	repeatGrant := consent(http.MethodPut, grant, second.AccessToken, "granted")
	require.NotNil(t, repeatGrant.UpdatedAt)
	assert.WithinDuration(t, *granted.UpdatedAt, *repeatGrant.UpdatedAt, 0, "retry should preserve the grant timestamp")

	revoked := consent(http.MethodPut, decline, second.AccessToken, "revoked")
	require.NotNil(t, revoked.UpdatedAt)
	read := consent(http.MethodGet, "", first.AccessToken, "revoked")
	require.NotNil(t, read.UpdatedAt)
	assert.WithinDuration(t, *revoked.UpdatedAt, *read.UpdatedAt, 0, "revocation should be visible to other sessions")
	repeatRevocation := consent(http.MethodPut, decline, first.AccessToken, "revoked")
	require.NotNil(t, repeatRevocation.UpdatedAt)
	assert.WithinDuration(t, *revoked.UpdatedAt, *repeatRevocation.UpdatedAt, 0, "retry should preserve the revocation timestamp")
	consent(http.MethodPut, grant, first.AccessToken, "granted")
	consent(http.MethodGet, "", other.AccessToken, "not_set")

	otherSession, err := auth.Authenticate(ctx, other.AccessToken)
	require.NoError(t, err)
	require.ErrorIs(t, auth.DeleteAccount(ctx, first.User.ID, otherSession.ID), service.ErrInvalidSession)

	var storedCode bool
	err = pool.QueryRow(ctx, "SELECT EXISTS (SELECT 1 FROM auth_email_codes WHERE email = $1)", address).Scan(&storedCode)
	require.NoError(t, err)
	assert.True(t, storedCode, "a failed deletion should preserve the email code")

	_, err = pool.Exec(ctx, `
		INSERT INTO step_reports (user_id, day, source, device_id, steps, observed_at)
		VALUES ($1, CURRENT_DATE, 'healthkit', gen_random_uuid(), 4200, NOW())
	`, first.User.ID)
	require.NoError(t, err)
	_, err = pool.Exec(ctx, `
		INSERT INTO step_day_claims (device_id, day, user_id) VALUES (gen_random_uuid(), CURRENT_DATE, $1)
	`, first.User.ID)
	require.NoError(t, err)
	_, err = pool.Exec(ctx, `
		INSERT INTO daily_point_awards (user_id, day, policy_version, eligible_steps, points)
		VALUES ($1, CURRENT_DATE, 1, 4200, 42)
	`, first.User.ID)
	require.NoError(t, err)

	deletionCodes := make(chan int, 2)
	for _, session := range []service.Session{first, second} {
		go func() { deletionCodes <- sendRequest(router, http.MethodDelete, "/me", "", session.AccessToken).Code }()
	}
	require.ElementsMatch(t, []int{http.StatusNoContent, http.StatusUnauthorized}, []int{<-deletionCodes, <-deletionCodes})
	call(http.MethodDelete, "/me", "", first.AccessToken, http.StatusUnauthorized)
	for _, session := range []service.Session{first, second} {
		call(http.MethodGet, "/me", "", session.AccessToken, http.StatusUnauthorized)
		call(http.MethodPut, consentPath, grant, session.AccessToken, http.StatusUnauthorized)
		body := jsonBody(t, refreshRequest{RefreshToken: session.RefreshToken})
		call(http.MethodPost, "/auth/refresh", body, "", http.StatusUnauthorized)
	}
	call(http.MethodGet, "/me", "", other.AccessToken, http.StatusOK)
	consent(http.MethodGet, "", other.AccessToken, "not_set")

	for _, check := range []struct {
		table string
		query string
		arg   any
	}{
		{"users", "SELECT EXISTS (SELECT 1 FROM users WHERE id = $1)", first.User.ID},
		{"auth_identities", "SELECT EXISTS (SELECT 1 FROM auth_identities WHERE user_id = $1)", first.User.ID},
		{"auth_sessions", "SELECT EXISTS (SELECT 1 FROM auth_sessions WHERE user_id = $1)", first.User.ID},
		{"health_consents", "SELECT EXISTS (SELECT 1 FROM health_consents WHERE user_id = $1)", first.User.ID},
		{"step_reports", "SELECT EXISTS (SELECT 1 FROM step_reports WHERE user_id = $1)", first.User.ID},
		{"step_goal_changes", "SELECT EXISTS (SELECT 1 FROM step_goal_changes WHERE user_id = $1)", first.User.ID},
		{"step_day_claims", "SELECT EXISTS (SELECT 1 FROM step_day_claims WHERE user_id = $1)", first.User.ID},
		{"daily_point_awards", "SELECT EXISTS (SELECT 1 FROM daily_point_awards WHERE user_id = $1)", first.User.ID},
		{"auth_email_codes", "SELECT EXISTS (SELECT 1 FROM auth_email_codes WHERE email = $1)", address},
		{"auth_password_attempts", "SELECT EXISTS (SELECT 1 FROM auth_password_attempts WHERE email_hash = $1)", service.PasswordAttemptKey(address)},
	} {
		var exists bool
		err := pool.QueryRow(ctx, check.query, check.arg).Scan(&exists)
		if assert.NoError(t, err, "check %s for deleted data", check.table) {
			assert.False(t, exists, "%s still has deleted account data", check.table)
		}
	}
}
