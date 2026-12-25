package service

import (
	"context"
	"crypto/aes"
	"crypto/cipher"
	"crypto/ecdsa"
	"crypto/elliptic"
	"crypto/rsa"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"math/big"
	"net/http"
	"net/url"
	"strings"
	"sync"
	"time"

	"github.com/golang-jwt/jwt/v5"
)

const (
	appleIssuer = "https://appleid.apple.com"
	// Apple rotates its keys, so they are read again after this long.
	appleKeysTTL = time.Hour
	// An unknown key ID reads the keys again, but no more often than this, so made-up tokens
	// cannot flood Apple with requests.
	appleKeysMinAge   = time.Minute
	appleSecretTTL    = 5 * time.Minute
	appleResponseSize = 64 << 10
)

type AppleConfig struct {
	// ClientID is the app's bundle ID.
	ClientID string
	TeamID   string
	KeyID    string
	// PrivateKey is the .p8 file's content. Line breaks may be written as \n.
	PrivateKey string
	// TokenKey is 32 random bytes in base64 that encrypt the stored Apple tokens.
	TokenKey string
	// BaseURL replaces Apple's address in tests.
	BaseURL string
}

type appleClaims struct {
	Nonce         string    `json:"nonce"`
	Email         string    `json:"email"`
	EmailVerified appleBool `json:"email_verified"`
	jwt.RegisteredClaims
}

// appleBool reads a boolean that Apple sends either as true or as "true".
type appleBool bool

func (b *appleBool) UnmarshalJSON(data []byte) error {
	*b = strings.Trim(string(data), `"`) == "true"
	return nil
}

type appleClient struct {
	clientID string
	teamID   string
	keyID    string
	key      *ecdsa.PrivateKey
	baseURL  string
	http     *http.Client

	mu     sync.Mutex
	keys   map[string]*rsa.PublicKey
	readAt time.Time
}

func newAppleClient(cfg AppleConfig) (*appleClient, error) {
	key, err := jwt.ParseECPrivateKeyFromPEM([]byte(strings.ReplaceAll(cfg.PrivateKey, `\n`, "\n")))
	if err != nil || key.Curve != elliptic.P256() {
		return nil, errors.New("APPLE_PRIVATE_KEY must be the content of the .p8 key file")
	}
	baseURL := cfg.BaseURL
	if baseURL == "" {
		baseURL = appleIssuer
	}
	return &appleClient{
		clientID: cfg.ClientID, teamID: cfg.TeamID, keyID: cfg.KeyID, key: key, baseURL: baseURL,
		// Requests carry secrets, so they never follow a redirect elsewhere.
		http: &http.Client{CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }},
	}, nil
}

// verify checks an identity token's signature, issuer, audience and expiry. The caller checks the nonce.
func (c *appleClient) verify(ctx context.Context, token string) (*appleClaims, error) {
	claims := &appleClaims{}
	_, err := jwt.ParseWithClaims(
		token,
		claims,
		func(token *jwt.Token) (any, error) {
			id, _ := token.Header["kid"].(string)
			return c.publicKey(ctx, id)
		},
		jwt.WithValidMethods([]string{jwt.SigningMethodRS256.Alg()}),
		jwt.WithIssuer(appleIssuer),
		jwt.WithAudience(c.clientID),
		jwt.WithExpirationRequired(),
	)
	if errors.Is(err, ErrAppleUnavailable) {
		return nil, err
	}
	if err != nil || claims.Subject == "" {
		return nil, ErrInvalidIdentity
	}
	return claims, nil
}

func (c *appleClient) publicKey(ctx context.Context, id string) (*rsa.PublicKey, error) {
	c.mu.Lock()
	defer c.mu.Unlock()
	key, known := c.keys[id]
	age := time.Since(c.readAt)
	if known && age < appleKeysTTL {
		return key, nil
	}
	if !known && age < appleKeysMinAge {
		return nil, ErrInvalidIdentity
	}
	keys, err := c.fetchKeys(ctx)
	if err != nil {
		return nil, err
	}
	c.keys, c.readAt = keys, time.Now()
	if key, known = keys[id]; !known {
		return nil, ErrInvalidIdentity
	}
	return key, nil
}

func (c *appleClient) fetchKeys(ctx context.Context) (map[string]*rsa.PublicKey, error) {
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, c.baseURL+"/auth/keys", nil)
	if err != nil {
		return nil, err
	}
	var set struct {
		Keys []struct {
			Type     string `json:"kty"`
			ID       string `json:"kid"`
			Modulus  string `json:"n"`
			Exponent string `json:"e"`
		} `json:"keys"`
	}
	status, err := c.send(req, &set)
	if err != nil {
		return nil, err
	}
	keys := make(map[string]*rsa.PublicKey, len(set.Keys))
	for _, key := range set.Keys {
		n, nErr := base64.RawURLEncoding.DecodeString(key.Modulus)
		e, eErr := base64.RawURLEncoding.DecodeString(key.Exponent)
		exponent := new(big.Int).SetBytes(e)
		if key.Type != "RSA" || key.ID == "" || nErr != nil || eErr != nil || len(n) < 256 || len(e) > 4 || exponent.Int64() < 3 {
			continue
		}
		keys[key.ID] = &rsa.PublicKey{N: new(big.Int).SetBytes(n), E: int(exponent.Int64())}
	}
	if status != http.StatusOK || len(keys) == 0 {
		return nil, fmt.Errorf("%w: reading keys returned status %d", ErrAppleUnavailable, status)
	}
	return keys, nil
}

// exchange spends a one-time authorization code and returns the refresh token. The code must
// belong to the same subject as the identity token it came with.
func (c *appleClient) exchange(ctx context.Context, code, subject string) (string, error) {
	var response struct {
		RefreshToken string `json:"refresh_token"`
		IDToken      string `json:"id_token"`
		Error        string `json:"error"`
	}
	status, err := c.post(ctx, "/auth/token", url.Values{"grant_type": {"authorization_code"}, "code": {code}}, &response)
	if err != nil {
		return "", err
	}
	if status == http.StatusBadRequest && response.Error == "invalid_grant" {
		return "", ErrInvalidIdentity
	}
	if status != http.StatusOK || response.RefreshToken == "" {
		return "", fmt.Errorf("%w: exchanging a code returned status %d %.40q", ErrAppleUnavailable, status, response.Error)
	}
	claims, err := c.verify(ctx, response.IDToken)
	if err != nil {
		return "", err
	}
	if claims.Subject != subject {
		return "", ErrInvalidIdentity
	}
	return response.RefreshToken, nil
}

// revoke succeeds for a token that was already revoked.
func (c *appleClient) revoke(ctx context.Context, refreshToken string) error {
	var response struct {
		Error string `json:"error"`
	}
	status, err := c.post(ctx, "/auth/revoke", url.Values{"token": {refreshToken}, "token_type_hint": {"refresh_token"}}, &response)
	if err != nil {
		return err
	}
	if status != http.StatusOK {
		return fmt.Errorf("%w: revoking a token returned status %d %.40q", ErrAppleUnavailable, status, response.Error)
	}
	return nil
}

func (c *appleClient) post(ctx context.Context, path string, form url.Values, target any) (int, error) {
	secret, err := c.clientSecret()
	if err != nil {
		return 0, err
	}
	form.Set("client_id", c.clientID)
	form.Set("client_secret", secret)
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, c.baseURL+path, strings.NewReader(form.Encode()))
	if err != nil {
		return 0, err
	}
	req.Header.Set("Content-Type", "application/x-www-form-urlencoded")
	return c.send(req, target)
}

// clientSecret signs the short-lived token that identifies this server to Apple.
func (c *appleClient) clientSecret() (string, error) {
	now := time.Now()
	token := jwt.NewWithClaims(jwt.SigningMethodES256, jwt.RegisteredClaims{
		Issuer:    c.teamID,
		Subject:   c.clientID,
		Audience:  jwt.ClaimStrings{appleIssuer},
		IssuedAt:  jwt.NewNumericDate(now),
		ExpiresAt: jwt.NewNumericDate(now.Add(appleSecretTTL)),
	})
	token.Header["kid"] = c.keyID
	return token.SignedString(c.key)
}

// send decodes a JSON body when there is one. Apple answers a revocation with an empty body.
func (c *appleClient) send(req *http.Request, target any) (int, error) {
	res, err := c.http.Do(req)
	if err != nil {
		return 0, fmt.Errorf("%w: %w", ErrAppleUnavailable, err)
	}
	defer res.Body.Close()
	body, err := io.ReadAll(io.LimitReader(res.Body, appleResponseSize))
	if err != nil {
		return 0, fmt.Errorf("%w: %w", ErrAppleUnavailable, err)
	}
	// Callers check the status and the fields they need.
	_ = json.Unmarshal(body, target)
	return res.StatusCode, nil
}

// tokenSealer encrypts tokens with AES-256-GCM before they are stored.
type tokenSealer struct{ aead cipher.AEAD }

func newTokenSealer(encodedKey string) (*tokenSealer, error) {
	key, err := base64.StdEncoding.DecodeString(encodedKey)
	if err != nil || len(key) != 32 {
		return nil, errors.New("APPLE_TOKEN_KEY must be 32 random bytes in base64")
	}
	block, err := aes.NewCipher(key)
	if err != nil {
		return nil, err
	}
	aead, err := cipher.NewGCMWithRandomNonce(block)
	return &tokenSealer{aead: aead}, err
}

func (s *tokenSealer) seal(token string) []byte {
	return s.aead.Seal(nil, nil, []byte(token), nil)
}

func (s *tokenSealer) open(sealed []byte) (string, error) {
	token, err := s.aead.Open(nil, nil, sealed, nil)
	if err != nil {
		return "", errors.New("a stored Apple token does not match APPLE_TOKEN_KEY")
	}
	return string(token), nil
}
