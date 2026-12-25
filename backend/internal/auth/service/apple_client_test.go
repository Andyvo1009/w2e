package service

import (
	"crypto/rand"
	"crypto/rsa"
	"encoding/base64"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestApplePublicKeyFollowsRotation(t *testing.T) {
	key, err := rsa.GenerateKey(rand.Reader, 2048)
	require.NoError(t, err)
	published, status := "old", http.StatusOK
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		w.WriteHeader(status)
		_ = json.NewEncoder(w).Encode(map[string]any{"keys": []map[string]string{
			{"kty": "RSA", "kid": published, "n": base64.RawURLEncoding.EncodeToString(key.N.Bytes()), "e": "AQAB"},
		}})
	}))
	t.Cleanup(server.Close)
	client := &appleClient{baseURL: server.URL, http: server.Client()}
	requireKey := func(id string, want error) {
		t.Helper()
		_, err := client.publicKey(t.Context(), id)
		require.ErrorIs(t, err, want)
	}

	requireKey("old", nil)
	published = "new"
	requireKey("new", ErrInvalidIdentity)
	client.readAt = time.Now().Add(-appleKeysMinAge)
	requireKey("new", nil)
	requireKey("old", ErrInvalidIdentity)

	client.readAt = time.Now().Add(-appleKeysTTL)
	status = http.StatusInternalServerError
	requireKey("new", ErrAppleUnavailable)
	status = http.StatusOK
	requireKey("new", nil)
	assert.WithinDuration(t, time.Now(), client.readAt, time.Minute)
}
