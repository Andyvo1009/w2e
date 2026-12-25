package handler

import (
	"context"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/Andyvo1009/w2e/backend/internal/auth/repository"
	"github.com/Andyvo1009/w2e/backend/internal/auth/service"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestSessionLifecycle(t *testing.T) {
	pool := testPool(t)
	subject := "test-" + t.Name()
	t.Cleanup(func() {
		_, err := pool.Exec(context.Background(), "DELETE FROM users WHERE id IN (SELECT user_id FROM auth_identities WHERE provider = 'google' AND provider_user_id = $1)", subject)
		assert.NoError(t, err)
	})

	verify := func(_ context.Context, token string) (service.GoogleIdentity, error) {
		if token != "test-identity" {
			return service.GoogleIdentity{}, service.ErrInvalidIdentity
		}
		return service.GoogleIdentity{Subject: subject, Email: "test@example.com", Name: "Test User"}, nil
	}
	auth := service.New(repository.New(pool), strings.Repeat("t", 32), verify)
	router := testRouter(auth, true, nil)
	call := func(method, path, body, token string, status int) *httptest.ResponseRecorder {
		t.Helper()
		return requireStatus(t, router, method, path, body, token, status)
	}
	refreshBody := func(token string) string {
		t.Helper()
		return jsonBody(t, refreshRequest{RefreshToken: token})
	}

	call(http.MethodGet, "/me", "", "", http.StatusUnauthorized)
	call(http.MethodPut, "/me", `{"full_name":"Test","daily_step_goal":6500}`, "", http.StatusUnauthorized)
	call(http.MethodPost, "/me/onboarding", "", "", http.StatusUnauthorized)
	call(http.MethodPost, "/auth/google", `{"id_token":"invalid"}`, "", http.StatusUnauthorized)
	const validIdentity = `{"id_token":"test-identity"}`
	session := decodeResponse[service.Session](t, call(http.MethodPost, "/auth/google", validIdentity, "", http.StatusOK))
	again := decodeResponse[service.Session](t, call(http.MethodPost, "/auth/google", validIdentity, "", http.StatusOK))
	require.NotEmpty(t, session.User.ID)
	assert.Equal(t, session.User.ID, again.User.ID, "repeat sign-in should reuse the identity")
	assert.True(t, session.RefreshToken != again.RefreshToken, "repeat sign-in should issue a separate session")

	user := decodeResponse[service.User](t, call(http.MethodGet, "/me", "", session.AccessToken, http.StatusOK))
	assert.Equal(t, session.User.ID, user.ID)
	assert.Nil(t, user.DailyStepGoal, "new users should start without a step goal")
	assert.Nil(t, session.User.OnboardedAt, "new users should see the first-time setup")
	assert.Contains(t, call(http.MethodGet, "/me", "", session.AccessToken, http.StatusOK).Body.String(), `"onboarded_at":null`)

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

	updated := decodeResponse[service.User](t, call(http.MethodPut, "/me", `{"full_name":"  An Nguyễn  ","daily_step_goal":6500}`, session.AccessToken, http.StatusOK))
	assert.Equal(t, session.User.ID, updated.ID)
	assert.Equal(t, "test@example.com", updated.Email)
	assert.Equal(t, "An Nguyễn", updated.FullName)
	goal := int32(6500)
	assert.Equal(t, &goal, updated.DailyStepGoal)

	assert.Nil(t, updated.OnboardedAt, "saving the profile should not finish the first-time setup")

	onboarded := decodeResponse[service.User](t, call(http.MethodPost, "/me/onboarding", "", session.AccessToken, http.StatusOK))
	require.NotNil(t, onboarded.OnboardedAt)
	assert.Equal(t, "An Nguyễn", onboarded.FullName)
	repeated := decodeResponse[service.User](t, call(http.MethodPost, "/me/onboarding", "", again.AccessToken, http.StatusOK))
	assert.Equal(t, onboarded.OnboardedAt, repeated.OnboardedAt, "repeating should keep the first time")
	signedIn := decodeResponse[service.Session](t, call(http.MethodPost, "/auth/google", validIdentity, "", http.StatusOK))
	assert.Equal(t, onboarded.OnboardedAt, signedIn.User.OnboardedAt, "another phone should not repeat the setup")

	otherProfile := decodeResponse[service.User](t, call(http.MethodGet, "/me", "", again.AccessToken, http.StatusOK))
	assert.Equal(t, &goal, otherProfile.DailyStepGoal, "other sessions should read the saved goal")

	next := decodeResponse[service.Session](t, call(http.MethodPost, "/auth/refresh", refreshBody(session.RefreshToken), "", http.StatusOK))
	assert.True(t, next.RefreshToken != session.RefreshToken, "refresh should rotate the token")
	assert.Equal(t, &goal, next.User.DailyStepGoal, "refreshed sessions should include the saved goal")
	assert.Equal(t, onboarded.OnboardedAt, next.User.OnboardedAt)
	call(http.MethodPost, "/auth/refresh", refreshBody(session.RefreshToken), "", http.StatusUnauthorized)
	call(http.MethodPost, "/auth/logout", refreshBody(next.RefreshToken), "", http.StatusNoContent)
	call(http.MethodGet, "/me", "", next.AccessToken, http.StatusUnauthorized)
	call(http.MethodPost, "/auth/refresh", refreshBody(next.RefreshToken), "", http.StatusUnauthorized)
	call(http.MethodGet, "/me", "", again.AccessToken, http.StatusOK)

	cleared := decodeResponse[service.User](t, call(http.MethodPut, "/me", `{"full_name":"","daily_step_goal":null}`, again.AccessToken, http.StatusOK))
	assert.Empty(t, cleared.FullName)
	assert.Nil(t, cleared.DailyStepGoal)
	assert.Equal(t, onboarded.OnboardedAt, cleared.OnboardedAt)
}
