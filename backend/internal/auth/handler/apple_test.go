package handler

import (
	"bytes"
	"context"
	"crypto/ecdsa"
	"crypto/elliptic"
	"crypto/rand"
	"crypto/rsa"
	"crypto/sha256"
	"crypto/x509"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"encoding/pem"
	"log"
	"math/big"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/Andyvo1009/w2e/backend/internal/auth/repository"
	"github.com/Andyvo1009/w2e/backend/internal/auth/service"
	"github.com/golang-jwt/jwt/v5"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

const (
	appleClientID = "com.example.dibo"
	appleTeamID   = "TEAM123456"
	appleKeyID    = "KEY1234567"
)

// fakeApple stands in for Apple's key, token and revocation endpoints.
type fakeApple struct {
	t         *testing.T
	pool      *pgxpool.Pool
	server    *httptest.Server
	clientKey *ecdsa.PrivateKey
	keys      map[string]*rsa.PrivateKey
	codes     map[string]string // unused code to subject
	revoked   []string
	keyReads  int
	down      bool
	apple     *service.AppleSignIn
	router    http.Handler
}

func newRSAKey(t *testing.T) *rsa.PrivateKey {
	t.Helper()
	key, err := rsa.GenerateKey(rand.Reader, 2048)
	require.NoError(t, err)
	return key
}

func newFakeApple(t *testing.T) *fakeApple {
	pool := testPool(t)
	clientKey, err := ecdsa.GenerateKey(elliptic.P256(), rand.Reader)
	require.NoError(t, err)
	f := &fakeApple{t: t, pool: pool, clientKey: clientKey, keys: map[string]*rsa.PrivateKey{"first": newRSAKey(t)}, codes: map[string]string{}}
	f.server = httptest.NewServer(http.HandlerFunc(f.serve))
	t.Cleanup(f.server.Close)

	_, err = pool.Exec(t.Context(), "DELETE FROM apple_revocations")
	require.NoError(t, err)
	auth := service.New(repository.New(pool), strings.Repeat("t", 32), nil)
	f.apple, err = service.NewAppleSignIn(auth, f.config())
	require.NoError(t, err)
	f.router = testAppleRouter(auth, f.apple)
	return f
}

func (f *fakeApple) config() service.AppleConfig {
	der, err := x509.MarshalPKCS8PrivateKey(f.clientKey)
	require.NoError(f.t, err)
	key := string(pem.EncodeToMemory(&pem.Block{Type: "PRIVATE KEY", Bytes: der}))
	return service.AppleConfig{
		ClientID: appleClientID, TeamID: appleTeamID, KeyID: appleKeyID,
		PrivateKey: strings.ReplaceAll(key, "\n", `\n`), // as one line in the environment
		TokenKey:   base64.StdEncoding.EncodeToString(bytes.Repeat([]byte{7}, 32)),
		BaseURL:    f.server.URL,
	}
}

func (f *fakeApple) serve(w http.ResponseWriter, r *http.Request) {
	answer := func(status int, body any) {
		w.WriteHeader(status)
		_ = json.NewEncoder(w).Encode(body)
	}
	if f.down {
		w.WriteHeader(http.StatusBadGateway)
		return
	}
	if r.URL.Path == "/auth/keys" {
		f.keyReads++
		keys := []map[string]string{}
		for id, key := range f.keys {
			keys = append(keys, map[string]string{
				"kty": "RSA", "kid": id,
				"n": base64.RawURLEncoding.EncodeToString(key.N.Bytes()),
				"e": base64.RawURLEncoding.EncodeToString(big.NewInt(int64(key.E)).Bytes()),
			})
		}
		answer(http.StatusOK, map[string]any{"keys": keys})
		return
	}

	secret, err := jwt.ParseWithClaims(r.FormValue("client_secret"), &jwt.RegisteredClaims{},
		func(*jwt.Token) (any, error) { return &f.clientKey.PublicKey, nil },
		jwt.WithValidMethods([]string{"ES256"}), jwt.WithIssuer(appleTeamID), jwt.WithSubject(appleClientID),
		jwt.WithAudience("https://appleid.apple.com"), jwt.WithExpirationRequired())
	if !assert.NoError(f.t, err) || !assert.Equal(f.t, appleKeyID, secret.Header["kid"]) || !assert.Equal(f.t, appleClientID, r.FormValue("client_id")) {
		answer(http.StatusBadRequest, map[string]string{"error": "invalid_client"})
		return
	}
	switch r.URL.Path {
	case "/auth/token":
		assert.Equal(f.t, "authorization_code", r.FormValue("grant_type"))
		code := r.FormValue("code")
		subject, ok := f.codes[code]
		if !ok {
			answer(http.StatusBadRequest, map[string]string{"error": "invalid_grant"})
			return
		}
		delete(f.codes, code)
		answer(http.StatusOK, map[string]string{"refresh_token": "refresh-" + code, "id_token": f.token("first", appleClaims(subject, ""))})
	case "/auth/revoke":
		assert.Equal(f.t, "refresh_token", r.FormValue("token_type_hint"))
		f.revoked = append(f.revoked, r.FormValue("token"))
	default:
		w.WriteHeader(http.StatusNotFound)
	}
}

func appleClaims(subject, nonce string) jwt.MapClaims {
	hash := sha256.Sum256([]byte(nonce))
	return jwt.MapClaims{
		"iss": "https://appleid.apple.com", "aud": appleClientID, "sub": subject, "nonce": hex.EncodeToString(hash[:]),
		"iat": time.Now().Unix(), "exp": time.Now().Add(10 * time.Minute).Unix(),
	}
}

func (f *fakeApple) token(keyID string, claims jwt.MapClaims) string {
	token := jwt.NewWithClaims(jwt.SigningMethodRS256, claims)
	token.Header["kid"] = keyID
	signed, err := token.SignedString(f.keys[keyID])
	require.NoError(f.t, err)
	return signed
}

type appleRequest struct {
	IdentityToken     string `json:"identity_token"`
	AuthorizationCode string `json:"authorization_code"`
	Nonce             string `json:"nonce"`
	FullName          string `json:"full_name,omitempty"`
}

// authorize returns the request that the app would send after the user approves.
func (f *fakeApple) authorize(subject string, change func(jwt.MapClaims)) appleRequest {
	nonce, code := rand.Text(), rand.Text()
	claims := appleClaims(subject, nonce)
	if change != nil {
		change(claims)
	}
	f.codes[code] = subject
	return appleRequest{IdentityToken: f.token("first", claims), AuthorizationCode: code, Nonce: nonce}
}

func (f *fakeApple) signIn(request appleRequest, status int) *httptest.ResponseRecorder {
	f.t.Helper()
	return requireStatus(f.t, f.router, http.MethodPost, "/auth/apple", jsonBody(f.t, request), "", status)
}

func (f *fakeApple) subject() string {
	subject := "apple-" + rand.Text()
	f.t.Cleanup(func() {
		_, err := f.pool.Exec(context.Background(), "DELETE FROM users WHERE id IN (SELECT user_id FROM auth_identities WHERE provider = 'apple' AND provider_user_id = $1)", subject)
		assert.NoError(f.t, err)
	})
	return subject
}

func (f *fakeApple) pending() int {
	f.t.Helper()
	var count int
	require.NoError(f.t, f.pool.QueryRow(f.t.Context(), "SELECT COUNT(*) FROM apple_revocations").Scan(&count))
	return count
}

func TestAppleSignIn(t *testing.T) {
	f := newFakeApple(t)
	subject := f.subject()
	const email = "relay@privaterelay.appleid.com"

	// An account with the same email must stay separate.
	var otherID string
	require.NoError(t, f.pool.QueryRow(t.Context(), "INSERT INTO users (id, email) VALUES (gen_random_uuid(), $1) RETURNING id::text", email).Scan(&otherID))
	t.Cleanup(func() {
		_, err := f.pool.Exec(context.Background(), "DELETE FROM users WHERE id = $1", otherID)
		assert.NoError(t, err)
	})

	first := f.authorize(subject, func(claims jwt.MapClaims) { claims["email"], claims["email_verified"] = email, "true" })
	first.FullName = "  Nguyễn Văn An "
	session := decodeResponse[service.Session](t, f.signIn(first, http.StatusOK))
	assert.NotEqual(t, otherID, session.User.ID, "an equal email should not link accounts")
	assert.Equal(t, email, session.User.Email)
	assert.Equal(t, "Nguyễn Văn An", session.User.FullName)
	assert.Nil(t, session.User.OnboardedAt)
	requireStatus(t, f.router, http.MethodGet, "/me", "", session.AccessToken, http.StatusOK)

	again := f.authorize(subject, nil)
	again.FullName = "Someone Else"
	repeated := decodeResponse[service.Session](t, f.signIn(again, http.StatusOK))
	assert.Equal(t, session.User, repeated.User, "a later sign-in should keep the account, email and name")
	assert.Equal(t, 1, f.keyReads, "Apple's keys should be cached")

	var stored []byte
	require.NoError(t, f.pool.QueryRow(t.Context(), "SELECT apple_refresh_token FROM auth_identities WHERE provider_user_id = $1", subject).Scan(&stored))
	assert.NotEmpty(t, stored)
	assert.NotContains(t, string(stored), "refresh-", "the token should be encrypted")

	unnamed := f.authorize(f.subject(), func(claims jwt.MapClaims) { claims["email"], claims["email_verified"] = email, false })
	unnamed.FullName = "Two\nlines"
	plain := decodeResponse[service.Session](t, f.signIn(unnamed, http.StatusOK))
	assert.Empty(t, plain.User.FullName, "an invalid name should be left out")
	assert.Empty(t, plain.User.Email, "an unverified email should be left out")
}

func TestAppleSignInRejectsInvalidIdentities(t *testing.T) {
	f := newFakeApple(t)
	subject := f.subject()
	set := func(name string, value any) func(jwt.MapClaims) {
		return func(claims jwt.MapClaims) { claims[name] = value }
	}
	for name, change := range map[string]func(jwt.MapClaims){
		"issuer":     set("iss", "https://example.com"),
		"audience":   set("aud", "com.example.other"),
		"expired":    set("exp", time.Now().Add(-time.Minute).Unix()),
		"no expiry":  func(claims jwt.MapClaims) { delete(claims, "exp") },
		"no subject": set("sub", ""),
		"no nonce":   func(claims jwt.MapClaims) { delete(claims, "nonce") },
		"nonce":      set("nonce", strings.Repeat("0", 64)),
	} {
		t.Run(name, func(t *testing.T) { f.signIn(f.authorize(subject, change), http.StatusUnauthorized) })
	}

	rawNonce := f.authorize(subject, nil)
	rawNonce.IdentityToken = f.token("first", func() jwt.MapClaims {
		claims := appleClaims(subject, "")
		claims["nonce"] = rawNonce.Nonce
		return claims
	}())
	f.signIn(rawNonce, http.StatusUnauthorized)

	forged := f.authorize(subject, nil)
	other := jwt.NewWithClaims(jwt.SigningMethodRS256, appleClaims(subject, forged.Nonce))
	other.Header["kid"] = "first"
	var err error
	forged.IdentityToken, err = other.SignedString(newRSAKey(t))
	require.NoError(t, err)
	f.signIn(forged, http.StatusUnauthorized)

	symmetric := f.authorize(subject, nil)
	hmac := jwt.NewWithClaims(jwt.SigningMethodHS256, appleClaims(subject, symmetric.Nonce))
	hmac.Header["kid"] = "first"
	symmetric.IdentityToken, err = hmac.SignedString(f.keys["first"].N.Bytes())
	require.NoError(t, err)
	f.signIn(symmetric, http.StatusUnauthorized)

	badCode := f.authorize(subject, nil)
	badCode.AuthorizationCode = "made-up"
	f.signIn(badCode, http.StatusUnauthorized)

	mixed := f.authorize(subject, nil)
	mixed.AuthorizationCode = f.authorize("someone-else", nil).AuthorizationCode
	f.signIn(mixed, http.StatusUnauthorized)

	valid := f.authorize(subject, nil)
	f.signIn(valid, http.StatusOK)
	f.codes[valid.AuthorizationCode] = subject // even if Apple accepted the code twice
	f.signIn(valid, http.StatusUnauthorized)

	for _, body := range []string{`{}`, `{"identity_token":"a","authorization_code":"b"}`, `{"identity_token":"a","authorization_code":"b","nonce":"c","user":"d"}`} {
		requireStatus(t, f.router, http.MethodPost, "/auth/apple", body, "", http.StatusBadRequest)
	}
}

func TestAppleKeyRotation(t *testing.T) {
	f := newFakeApple(t)
	subject := f.subject()
	f.signIn(f.authorize(subject, nil), http.StatusOK)

	f.keys["second"] = newRSAKey(t)
	rotated := f.authorize(subject, nil)
	rotated.IdentityToken = f.token("second", appleClaims(subject, rotated.Nonce))
	f.signIn(rotated, http.StatusUnauthorized)
	assert.Equal(t, 1, f.keyReads, "unknown key IDs should not read the keys again within a minute")
}

func TestAppleUnavailable(t *testing.T) {
	f := newFakeApple(t)
	var output bytes.Buffer
	previous := log.Writer()
	log.SetOutput(&output)
	t.Cleanup(func() { log.SetOutput(previous) })

	f.down = true
	request := f.authorize(f.subject(), nil)
	assert.JSONEq(t, `{"code":"apple_unavailable"}`, f.signIn(request, http.StatusServiceUnavailable).Body.String())
	f.down = false
	f.signIn(request, http.StatusOK)

	for _, secret := range []string{request.IdentityToken, request.AuthorizationCode, request.Nonce, "BEGIN"} {
		assert.NotContains(t, output.String(), secret)
	}
}

func TestAppleRevocationAfterDeletion(t *testing.T) {
	f := newFakeApple(t)
	request := f.authorize(f.subject(), nil)
	session := decodeResponse[service.Session](t, f.signIn(request, http.StatusOK))

	f.down = true
	requireStatus(t, f.router, http.MethodDelete, "/me", "", session.AccessToken, http.StatusNoContent)
	requireStatus(t, f.router, http.MethodGet, "/me", "", session.AccessToken, http.StatusUnauthorized)
	assert.Equal(t, 1, f.pending(), "the revocation should wait after the account is gone")
	require.ErrorIs(t, f.apple.RevokePending(t.Context()), service.ErrAppleUnavailable)
	assert.Equal(t, 1, f.pending(), "a failed revocation should stay")

	f.down = false
	require.NoError(t, f.apple.RevokePending(t.Context()))
	assert.Empty(t, f.revoked, "a failed revocation should not be repeated right away")
	_, err := f.pool.Exec(t.Context(), "UPDATE apple_revocations SET attempted_at = NOW() - INTERVAL '11 minutes'")
	require.NoError(t, err)
	require.NoError(t, f.apple.RevokePending(t.Context()))
	assert.Equal(t, []string{"refresh-" + request.AuthorizationCode}, f.revoked)
	assert.Zero(t, f.pending())

	// A sign-in that finishes after the deletion must not leave a token behind.
	err = repository.New(f.pool).SaveAppleToken(t.Context(), session.User.ID, []byte("sealed"))
	require.ErrorIs(t, err, service.ErrInvalidIdentity)
	assert.Equal(t, 1, f.pending())
	_, err = f.pool.Exec(t.Context(), "DELETE FROM apple_revocations")
	require.NoError(t, err)
}

func TestAppleRevokesSoonAfterDeletion(t *testing.T) {
	f := newFakeApple(t)
	session := decodeResponse[service.Session](t, f.signIn(f.authorize(f.subject(), nil), http.StatusOK))
	ctx, stop := context.WithCancel(t.Context())
	done := make(chan struct{})
	go func() {
		defer close(done)
		f.apple.RevokeEvery(ctx, time.Hour)
	}()
	requireStatus(t, f.router, http.MethodDelete, "/me", "", session.AccessToken, http.StatusNoContent)
	assert.Eventually(t, func() bool { return f.pending() == 0 }, 5*time.Second, 10*time.Millisecond)
	stop()
	<-done
	assert.Len(t, f.revoked, 1)
}

func TestAppleConfiguration(t *testing.T) {
	apple, err := service.NewAppleSignIn(nil, service.AppleConfig{})
	require.NoError(t, err)
	assert.Nil(t, apple)
	requireStatus(t, testAppleRouter(service.New(nil, strings.Repeat("t", 32), nil), apple), http.MethodPost, "/auth/apple", `{}`, "", http.StatusNotFound)

	key, err := ecdsa.GenerateKey(elliptic.P256(), rand.Reader)
	require.NoError(t, err)
	complete := (&fakeApple{t: t, clientKey: key, server: &httptest.Server{}}).config()
	_, err = service.NewAppleSignIn(nil, complete)
	require.NoError(t, err)
	for name, change := range map[string]func(*service.AppleConfig){
		"no private key":    func(c *service.AppleConfig) { c.PrivateKey = "" },
		"no token key":      func(c *service.AppleConfig) { c.TokenKey = "" },
		"wrong private key": func(c *service.AppleConfig) { c.PrivateKey = "not a key" },
		"short token key":   func(c *service.AppleConfig) { c.TokenKey = "c2hvcnQ=" },
	} {
		t.Run(name, func(t *testing.T) {
			broken := complete
			change(&broken)
			apple, err := service.NewAppleSignIn(nil, broken)
			require.Error(t, err)
			assert.Nil(t, apple)
			assert.NotContains(t, err.Error(), "not a key")
		})
	}
}
