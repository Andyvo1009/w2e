package handler

import (
	"context"
	"crypto/rand"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"testing"

	"github.com/Andyvo1009/w2e/backend/internal/auth/repository"
	"github.com/Andyvo1009/w2e/backend/internal/auth/service"
	"github.com/go-chi/chi/v5"
	"github.com/golang-jwt/jwt/v5"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

const (
	methodsPath  = "/me/sign-in-methods"
	linkPassword = "Đường mòn ven sông yên tĩnh"
)

// linkFixture has every sign-in method. A Google token "google:<subject>" is valid.
type linkFixture struct {
	*fakeApple
	mail *recordedEmail
}

func newLinkFixture(t *testing.T) *linkFixture {
	f := &linkFixture{fakeApple: newFakeApple(t), mail: &recordedEmail{}}
	secret := strings.Repeat("t", 32)
	auth := service.New(repository.New(f.pool), secret, func(_ context.Context, token string) (service.GoogleIdentity, error) {
		subject, ok := strings.CutPrefix(token, "google:")
		if !ok {
			return service.GoogleIdentity{}, service.ErrInvalidIdentity
		}
		return service.GoogleIdentity{Subject: subject, Email: subject + "@gmail.example", Name: "Google Name"}, nil
	})
	var err error
	f.apple, err = service.NewAppleSignIn(auth, f.config())
	require.NoError(t, err)
	router := chi.NewRouter()
	h := New(auth, true, service.NewEmailSignIn(auth, f.mail, secret), f.apple)
	registerTest(router, h)
	router.With(h.RequireAuth, h.RequireRole(service.RoleOperator)).Get("/operator", h.me)
	f.router = router
	return f
}

func (f *linkFixture) google(subject string) service.Session {
	f.t.Helper()
	res := requireStatus(f.t, f.router, http.MethodPost, "/auth/google", jsonBody(f.t, googleRequest{IDToken: "google:" + subject}), "", http.StatusOK)
	session := decodeResponse[service.Session](f.t, res)
	f.t.Cleanup(func() {
		_, err := f.pool.Exec(context.Background(), "DELETE FROM users WHERE id = $1", session.User.ID)
		assert.NoError(f.t, err)
	})
	return session
}

// newAddress returns an unused address whose code and attempts are removed afterwards.
func (f *linkFixture) newAddress() string {
	address := "link-" + strings.ToLower(rand.Text()) + "@example.com"
	cleanEmailAccount(f.t, f.pool, address)
	return address
}

func (f *linkFixture) post(path string, body any, session service.Session, status int, code string) *httptest.ResponseRecorder {
	f.t.Helper()
	res := requireStatus(f.t, f.router, http.MethodPost, methodsPath+path, jsonBody(f.t, body), session.AccessToken, status)
	if code != "" {
		assert.JSONEq(f.t, `{"code":"`+code+`"}`, res.Body.String())
	}
	return res
}

func (f *linkFixture) requestCode(address string, session service.Session) string {
	f.t.Helper()
	f.post("/email/code", emailCodeRequest{Email: address}, session, http.StatusNoContent, "")
	require.Equal(f.t, strings.ToLower(address), f.mail.address)
	return f.mail.code
}

func (f *linkFixture) methods(session service.Session) signInMethods {
	f.t.Helper()
	return decodeResponse[signInMethods](f.t, requireStatus(f.t, f.router, http.MethodGet, methodsPath, "", session.AccessToken, http.StatusOK))
}

func (f *linkFixture) age(session service.Session, createdAt string) {
	f.t.Helper()
	_, err := f.pool.Exec(f.t.Context(), "UPDATE auth_sessions SET created_at = "+createdAt+" WHERE user_id = $1", session.User.ID)
	require.NoError(f.t, err)
}

func TestLinkEveryMethod(t *testing.T) {
	f := newLinkFixture(t)
	googleSubject, address := rand.Text(), f.newAddress()
	session := f.google(googleSubject)
	other := f.google(rand.Text())

	methods := f.methods(session)
	assert.Equal(t, []service.SignInMethod{{Provider: "google", Email: googleSubject + "@gmail.example"}}, methods.Linked)
	assert.Equal(t, []string{"apple", "email"}, methods.Available)
	assert.True(t, methods.RecentSignIn)

	code := f.requestCode(strings.ToUpper(address), session)
	linked := decodeResponse[signInMethods](t, f.post("/email", emailPasswordRequest{Email: address, Code: code, Password: linkPassword}, session, http.StatusOK, ""))
	assert.Equal(t, []string{"apple"}, linked.Available)
	f.post("/email", emailPasswordRequest{Email: address, Code: code, Password: linkPassword}, session, http.StatusBadRequest, "invalid_code")

	appleSubject := f.subject()
	request := f.authorize(appleSubject, func(claims jwt.MapClaims) {
		claims["email"], claims["email_verified"] = "relay@privaterelay.appleid.com", true
	})
	linked = decodeResponse[signInMethods](t, f.post("/apple", request, session, http.StatusOK, ""))
	assert.Empty(t, linked.Available)
	assert.Len(t, linked.Linked, 3)
	f.codes[request.AuthorizationCode] = appleSubject // even if Apple accepted the code twice
	f.post("/apple", request, session, http.StatusBadRequest, "invalid_identity")

	// Every method opens the same account, which keeps its email, name and sessions.
	password := jsonBody(t, map[string]string{"email": address, "password": linkPassword})
	byEmail := decodeResponse[service.Session](t, requireStatus(t, f.router, http.MethodPost, "/auth/email/password", password, "", http.StatusOK))
	byApple := decodeResponse[service.Session](t, f.signIn(f.authorize(appleSubject, nil), http.StatusOK))
	assert.Equal(t, session.User, byEmail.User)
	assert.Equal(t, session.User, byApple.User)
	assert.Equal(t, session.User, f.google(googleSubject).User)
	requireStatus(t, f.router, http.MethodGet, "/me", "", session.AccessToken, http.StatusOK)

	// Linking the same identities again changes nothing, and another one is refused.
	f.post("/google", googleRequest{IDToken: "google:" + googleSubject}, session, http.StatusOK, "")
	f.post("/google", googleRequest{IDToken: "google:" + rand.Text()}, session, http.StatusConflict, "method_already_linked")
	f.post("/apple", f.authorize(appleSubject, nil), session, http.StatusOK, "")
	clearEmailCooldown(t, f.pool, address)
	code = f.requestCode(address, session)
	f.post("/email", emailPasswordRequest{Email: address, Code: code, Password: "Một mật khẩu hoàn toàn khác"}, session, http.StatusOK, "")
	requireStatus(t, f.router, http.MethodPost, "/auth/email/password", password, "", http.StatusOK)
	second := f.newAddress()
	f.post("/email", emailPasswordRequest{Email: second, Code: f.requestCode(second, session), Password: linkPassword}, session, http.StatusConflict, "method_already_linked")
	assert.Equal(t, linked.Linked, f.methods(session).Linked)
	assert.Zero(t, f.pending())

	// An identity of another account is refused without a change to either account.
	f.post("/google", googleRequest{IDToken: "google:" + googleSubject}, other, http.StatusConflict, "identity_taken")
	f.post("/apple", f.authorize(appleSubject, nil), other, http.StatusConflict, "identity_taken")
	clearEmailCooldown(t, f.pool, address)
	f.post("/email", emailPasswordRequest{Email: address, Code: f.requestCode(address, other), Password: "Một mật khẩu hoàn toàn khác"}, other, http.StatusConflict, "identity_taken")
	requireStatus(t, f.router, http.MethodPost, "/auth/email/password", password, "", http.StatusOK)
	assert.Len(t, f.methods(other).Linked, 1)
	assert.Zero(t, f.pending(), "refusing a taken identity must not revoke its owner's Apple authorization")

	// A password reset ends every session, and the other methods still work.
	clearEmailCooldown(t, f.pool, address)
	requireStatus(t, f.router, http.MethodPost, "/auth/email/password/code", jsonBody(t, emailCodeRequest{Email: address}), "", http.StatusNoContent)
	requireStatus(t, f.router, http.MethodPost, "/auth/email/password/reset", jsonBody(t, emailPasswordRequest{Email: address, Code: f.mail.code, Password: "Bước chân quanh khu phố"}), "", http.StatusNoContent)
	requireStatus(t, f.router, http.MethodGet, "/me", "", session.AccessToken, http.StatusUnauthorized)
	session = f.google(googleSubject)

	// Deletion removes every method and queues the Apple token.
	requireStatus(t, f.router, http.MethodDelete, "/me", "", session.AccessToken, http.StatusNoContent)
	assert.Equal(t, 1, f.pending())
	assert.NotEqual(t, session.User.ID, f.google(googleSubject).User.ID)
	var codes int
	require.NoError(t, f.pool.QueryRow(t.Context(), "SELECT COUNT(*) FROM auth_email_codes WHERE email = $1", address).Scan(&codes))
	assert.Zero(t, codes)
	_, err := f.pool.Exec(t.Context(), "DELETE FROM apple_revocations")
	require.NoError(t, err)
}

func TestLinkNeedsRecentSignIn(t *testing.T) {
	f := newLinkFixture(t)
	session := f.google(rand.Text())
	address := f.newAddress()
	code := f.requestCode(address, session)
	clearEmailCooldown(t, f.pool, address)
	f.mail.code = ""

	for name, createdAt := range map[string]string{"old": "NOW() - INTERVAL '16 minutes'", "unknown": "NULL"} {
		t.Run(name, func(t *testing.T) {
			f.age(session, createdAt)
			// Refreshing does not count as signing in.
			refreshed := requireStatus(t, f.router, http.MethodPost, "/auth/refresh", jsonBody(t, refreshRequest{RefreshToken: session.RefreshToken}), "", http.StatusOK)
			session = decodeResponse[service.Session](t, refreshed)

			assert.False(t, f.methods(session).RecentSignIn)
			f.post("/google", googleRequest{IDToken: "google:" + rand.Text()}, session, http.StatusForbidden, "recent_sign_in_required")
			f.post("/apple", f.authorize(f.subject(), nil), session, http.StatusForbidden, "recent_sign_in_required")
			f.post("/email/code", emailCodeRequest{Email: address}, session, http.StatusForbidden, "recent_sign_in_required")
			f.post("/email", emailPasswordRequest{Email: address, Code: code, Password: linkPassword}, session, http.StatusForbidden, "recent_sign_in_required")
			assert.Empty(t, f.mail.code, "a stale session must not send email")
			assert.Len(t, f.methods(session).Linked, 1)
		})
	}

	// The store checks again, in case the session ages or ends while the identity is verified.
	repo := repository.New(f.pool)
	var record service.SessionRecord
	record.User.ID = session.User.ID
	require.NoError(t, f.pool.QueryRow(t.Context(), "SELECT id::text FROM auth_sessions WHERE user_id = $1", record.User.ID).Scan(&record.ID))
	identity := service.Identity{Provider: "apple", Subject: f.subject(), AppleToken: []byte("sealed")}
	require.ErrorIs(t, repo.LinkIdentity(t.Context(), record, 15*60e9, identity), service.ErrSignInTooOld)
	requireStatus(t, f.router, http.MethodPost, "/auth/logout", jsonBody(t, refreshRequest{RefreshToken: session.RefreshToken}), "", http.StatusNoContent)
	require.ErrorIs(t, repo.LinkIdentity(t.Context(), record, 15*60e9, identity), service.ErrInvalidSession)

	f.post("/google", googleRequest{IDToken: "google:x"}, session, http.StatusUnauthorized, "invalid_session")
	for _, path := range []string{"/google", "/apple", "/email/code", "/email"} {
		f.post(path, struct{}{}, service.Session{}, http.StatusUnauthorized, "invalid_session")
	}
}

func TestLinkRejectsUnprovenIdentities(t *testing.T) {
	f := newLinkFixture(t)
	session := f.google(rand.Text())
	unused, taken := f.newAddress(), f.newAddress()
	owner := f.google(rand.Text())
	f.post("/email", emailPasswordRequest{Email: taken, Code: f.requestCode(taken, owner), Password: linkPassword}, owner, http.StatusOK, "")
	clearEmailCooldown(t, f.pool, taken)

	// Both addresses get the same answers until the code is right.
	for _, address := range []string{unused, taken} {
		code := f.requestCode(address, session)
		f.post("/email/code", emailCodeRequest{Email: address}, session, http.StatusTooManyRequests, "retry_later")
		f.post("/email", emailPasswordRequest{Email: address, Code: code, Password: "short"}, session, http.StatusBadRequest, "invalid_password")
		wrong := "00000000"
		if code == wrong {
			wrong = "00000001"
		}
		for range 5 {
			f.post("/email", emailPasswordRequest{Email: address, Code: wrong, Password: linkPassword}, session, http.StatusBadRequest, "invalid_code")
		}
		f.post("/email", emailPasswordRequest{Email: address, Code: code, Password: linkPassword}, session, http.StatusBadRequest, "invalid_code")
	}

	// A code only works for the purpose that it was sent for.
	clearEmailCooldown(t, f.pool, unused)
	body := emailPasswordRequest{Email: unused, Code: f.requestCode(unused, session), Password: linkPassword}
	requireStatus(t, f.router, http.MethodPost, "/auth/email/password/reset", jsonBody(t, body), "", http.StatusUnauthorized)
	clearEmailCooldown(t, f.pool, unused)
	requireStatus(t, f.router, http.MethodPost, "/auth/email/password/code", jsonBody(t, emailCodeRequest{Email: unused}), "", http.StatusNoContent)
	body.Code = f.mail.code
	f.post("/email", body, session, http.StatusBadRequest, "invalid_code")

	f.post("/email/code", emailCodeRequest{Email: "not an address"}, session, http.StatusBadRequest, "invalid_email")
	f.post("/google", googleRequest{IDToken: "forged"}, session, http.StatusBadRequest, "invalid_identity")
	f.post("/google", googleRequest{}, session, http.StatusBadRequest, "invalid_request")
	f.post("/apple", appleRequest{}, session, http.StatusBadRequest, "invalid_request")
	badCode := f.authorize(f.subject(), nil)
	badCode.AuthorizationCode = "made-up"
	f.post("/apple", badCode, session, http.StatusBadRequest, "invalid_identity")
	f.down = true
	f.post("/apple", f.authorize(f.subject(), nil), session, http.StatusServiceUnavailable, "apple_unavailable")
	f.down = false
	assert.Len(t, f.methods(session).Linked, 1)

	// An equal email never links or finds an account.
	address := rand.Text() + "@gmail.example"
	same := f.google(strings.TrimSuffix(address, "@gmail.example"))
	require.Equal(t, address, same.User.Email)
	assert.Equal(t, []string{"apple", "email"}, f.methods(same).Available)
}

// A second Apple ID is refused, and Apple is told that Dibo no longer uses it.
func TestLinkRevokesUnusedAppleAuthorization(t *testing.T) {
	f := newLinkFixture(t)
	session := f.google(rand.Text())
	f.post("/apple", f.authorize(f.subject(), nil), session, http.StatusOK, "")
	unused := f.authorize(f.subject(), nil)
	f.post("/apple", unused, session, http.StatusConflict, "method_already_linked")
	require.NoError(t, f.apple.RevokePending(t.Context()))
	assert.Equal(t, []string{"refresh-" + unused.AuthorizationCode}, f.revoked)

	owned := f.subject()
	f.signIn(f.authorize(owned, nil), http.StatusOK)
	f.post("/apple", f.authorize(owned, nil), session, http.StatusConflict, "identity_taken")
	assert.Zero(t, f.pending())
}

func TestLinkKeepsOperatorAccessSeparate(t *testing.T) {
	f := newLinkFixture(t)
	operatorSubject := rand.Text()
	operator, customer := f.google(operatorSubject), f.google(rand.Text())
	_, err := f.pool.Exec(t.Context(), "UPDATE users SET role = 'operator' WHERE id = $1", operator.User.ID)
	require.NoError(t, err)

	f.post("/google", googleRequest{IDToken: "google:" + operatorSubject}, customer, http.StatusConflict, "identity_taken")
	address := f.newAddress()
	f.post("/email", emailPasswordRequest{Email: address, Code: f.requestCode(address, customer), Password: linkPassword}, customer, http.StatusOK, "")
	requireStatus(t, f.router, http.MethodGet, "/operator", "", customer.AccessToken, http.StatusForbidden)
	// `make grant-operator` finds accounts by this address, so linking must not change it.
	assert.Equal(t, customer.User.Email, decodeResponse[service.User](t, requireStatus(t, f.router, http.MethodGet, "/me", "", customer.AccessToken, http.StatusOK)).Email)
}

func TestLinkConcurrently(t *testing.T) {
	f := newLinkFixture(t)
	// statuses links the token for each session at the same time.
	statuses := func(sessions []service.Session, tokens []string) map[int]int {
		results := make([]int, len(sessions))
		var group sync.WaitGroup
		for i := range sessions {
			body := jsonBody(t, googleRequest{IDToken: tokens[i]})
			group.Go(func() {
				results[i] = sendRequest(f.router, http.MethodPost, methodsPath+"/google", body, sessions[i].AccessToken).Code
			})
		}
		group.Wait()
		counts := map[int]int{}
		for _, status := range results {
			counts[status]++
		}
		return counts
	}
	appleUser := func() service.Session {
		return decodeResponse[service.Session](t, f.signIn(f.authorize(f.subject(), nil), http.StatusOK))
	}
	const requests = 8
	repeat := func(value string) []string {
		return strings.Split(strings.Repeat(value+" ", requests-1)+value, " ")
	}

	var sessions []service.Session
	for range requests {
		sessions = append(sessions, appleUser())
	}
	assert.Equal(t, map[int]int{http.StatusOK: 1, http.StatusConflict: requests - 1}, statuses(sessions, repeat("google:"+rand.Text())), "one identity for many accounts")

	same := make([]service.Session, requests)
	one := appleUser()
	for i := range same {
		same[i] = one
	}
	assert.Equal(t, map[int]int{http.StatusOK: requests}, statuses(same, repeat("google:"+rand.Text())), "one identity for one account")

	one = appleUser()
	tokens := make([]string, requests)
	for i := range same {
		same[i], tokens[i] = one, "google:"+rand.Text()
	}
	assert.Equal(t, map[int]int{http.StatusOK: 1, http.StatusConflict: requests - 1}, statuses(same, tokens), "many identities for one account")
	assert.Len(t, f.methods(one).Linked, 2)
}
