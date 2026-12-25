package voucher

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"net/url"
	"os"
	"testing"
	"time"

	authhandler "github.com/Andyvo1009/w2e/backend/internal/auth/handler"
	authrepo "github.com/Andyvo1009/w2e/backend/internal/auth/repository"
	authservice "github.com/Andyvo1009/w2e/backend/internal/auth/service"
	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func testPool(t *testing.T) *pgxpool.Pool {
	t.Helper()
	databaseURL := os.Getenv("AUTH_TEST_DATABASE_URL")
	if databaseURL == "" {
		t.Skip("set AUTH_TEST_DATABASE_URL to a migrated test database")
	}

	pool, err := pgxpool.New(t.Context(), databaseURL)
	require.NoError(t, err)
	t.Cleanup(pool.Close)
	return pool
}

func createPartner(t *testing.T, pool *pgxpool.Pool) string {
	t.Helper()
	var id string
	require.NoError(t, pool.QueryRow(t.Context(), "INSERT INTO partners (name) VALUES ('Test partner') RETURNING id::text").Scan(&id))
	t.Cleanup(func() {
		ctx := context.Background()
		for _, query := range []string{
			"DELETE FROM voucher_codes WHERE campaign_id IN (SELECT id FROM voucher_campaigns WHERE partner_id = $1)",
			"DELETE FROM voucher_campaigns WHERE partner_id = $1",
			"DELETE FROM partners WHERE id = $1",
		} {
			_, err := pool.Exec(ctx, query, id)
			assert.NoError(t, err)
		}
	})
	return id
}

type campaign struct {
	category       Category
	price          int32
	inactive       bool
	startsIn, ends string // PostgreSQL intervals from now
	codes          []bool // one per code; true means assigned
	limit          int32  // redemptions per user; 0 means unlimited
	steps          int32  // required steps; 0 means none
}

func createCampaign(t *testing.T, pool *pgxpool.Pool, partnerID string, c campaign) string {
	t.Helper()
	if c.startsIn == "" {
		c.startsIn = "-1 day"
	}
	var id string
	require.NoError(t, pool.QueryRow(t.Context(), `
		INSERT INTO voucher_campaigns (partner_id, title, category, points_price, terms, valid_days, active, starts_at, ends_at, limit_per_user, required_steps)
		VALUES ($1, 'Test voucher', $2, $3, 'Test terms', 30, $4, NOW() + $5::text::interval, NOW() + NULLIF($6::text, '')::interval, NULLIF($7::integer, 0), NULLIF($8::integer, 0))
		RETURNING id::text
	`, partnerID, string(c.category), c.price, !c.inactive, c.startsIn, c.ends, c.limit, c.steps).Scan(&id))
	for i, assigned := range c.codes {
		_, err := pool.Exec(t.Context(), `
			INSERT INTO voucher_codes (campaign_id, code, assigned_at)
			VALUES ($1, 'CODE-' || $2::integer, CASE WHEN $3 THEN NOW() END)
		`, id, i, assigned)
		require.NoError(t, err)
	}
	return id
}

// signedInRouter serves the voucher routes and returns an access token for userID.
func signedInRouter(t *testing.T, pool *pgxpool.Pool, userID string) (http.Handler, string) {
	t.Helper()
	const secret = "voucher-test-secret-with-32-characters"
	var sessionID string
	require.NoError(t, pool.QueryRow(t.Context(), `
		INSERT INTO auth_sessions (id, user_id, refresh_hash, expires_at)
		VALUES (gen_random_uuid(), $1, $2, NOW() + INTERVAL '1 hour') RETURNING id::text
	`, userID, []byte(userID)).Scan(&sessionID))
	token, err := authservice.NewTokenManager(secret, time.Hour).Issue(userID, sessionID)
	require.NoError(t, err)
	router := chi.NewRouter()
	router.Use(authhandler.New(authservice.New(authrepo.New(pool), secret, nil), false, nil, nil).RequireAuth)
	NewHandler(newService(pool)).Register(router)
	return router, token
}

func TestCatalog(t *testing.T) {
	pool := testPool(t)
	partnerID := createPartner(t, pool)
	// High prices keep these after any sample vouchers in the test database.
	const base = 2_000_000_000
	inStock := createCampaign(t, pool, partnerID, campaign{category: CategoryCoffee, price: base + 1, ends: "1 day", codes: []bool{true, false}})
	soldOut := createCampaign(t, pool, partnerID, campaign{category: CategoryFood, price: base + 2, codes: []bool{true}})
	noCodes := createCampaign(t, pool, partnerID, campaign{category: CategoryFood, price: base + 2})
	hidden := map[string]string{
		"inactive":    createCampaign(t, pool, partnerID, campaign{category: CategoryCoffee, price: base + 1, inactive: true, codes: []bool{false}}),
		"not started": createCampaign(t, pool, partnerID, campaign{category: CategoryCoffee, price: base + 1, startsIn: "1 hour", codes: []bool{false}}),
		"ended":       createCampaign(t, pool, partnerID, campaign{category: CategoryCoffee, price: base + 1, ends: "-1 hour", codes: []bool{false}}),
	}

	router, token := signedInRouter(t, pool, createWalker(t, pool, 0))
	get := func(path string, status int) *httptest.ResponseRecorder {
		t.Helper()
		res := httptest.NewRecorder()
		req := httptest.NewRequest(http.MethodGet, path, nil)
		req.Header.Set("Authorization", "Bearer "+token)
		router.ServeHTTP(res, req)
		require.Equalf(t, status, res.Code, "%s: %s", path, res.Body)
		return res
	}
	// list follows cursors to the end and returns this test's vouchers in order.
	list := func(query string) (ids []string, available map[string]bool) {
		t.Helper()
		available = map[string]bool{}
		cursor := formatCursor(Position{PointsPrice: base, ID: "00000000-0000-0000-0000-000000000000"})
		for {
			var page listResponse
			require.NoError(t, json.NewDecoder(get("/vouchers?"+query+"&cursor="+url.QueryEscape(cursor), http.StatusOK).Body).Decode(&page))
			for _, voucher := range page.Vouchers {
				ids = append(ids, voucher.ID)
				available[voucher.ID] = voucher.Available
			}
			if page.NextCursor == nil {
				return ids, available
			}
			cursor = *page.NextCursor
		}
	}

	ids, available := list("limit=50")
	require.Len(t, ids, 3, "inactive, unstarted and ended vouchers should be hidden")
	assert.Equal(t, inStock, ids[0], "the cheapest voucher should come first")
	assert.ElementsMatch(t, []string{soldOut, noCodes}, ids[1:])
	assert.Equal(t, map[string]bool{inStock: true, soldOut: false, noCodes: false}, available)

	paged, _ := list("limit=1")
	assert.Equal(t, ids, paged, "paging should return every voucher once, including equal prices")
	coffee, _ := list("limit=50&category=coffee")
	assert.Equal(t, []string{inStock}, coffee)

	var voucher voucherResponse
	require.NoError(t, json.NewDecoder(get("/vouchers/"+inStock, http.StatusOK).Body).Decode(&voucher))
	assert.Equal(t, "Test partner", voucher.Partner)
	assert.Equal(t, "Test terms", voucher.Terms)
	assert.EqualValues(t, base+1, voucher.PointsPrice)
	assert.EqualValues(t, 30, voucher.ValidDays)
	assert.NotNil(t, voucher.EndsAt)
	assert.True(t, voucher.Available)
	assert.NotContains(t, get("/vouchers/"+inStock, http.StatusOK).Body.String(), "CODE-", "codes should never be exposed")

	for name, id := range hidden {
		t.Run(name, func(t *testing.T) { get("/vouchers/"+id, http.StatusNotFound) })
	}
}

func TestRejectsInvalidRequests(t *testing.T) {
	router := chi.NewRouter()
	NewHandler(NewService(nil, nil)).Register(router)
	tests := []struct {
		path   string
		status int
		code   string
	}{
		{"/vouchers?limit=0", http.StatusBadRequest, "invalid_request"},
		{"/vouchers?limit=51", http.StatusBadRequest, "invalid_request"},
		{"/vouchers?category=cash", http.StatusBadRequest, "invalid_request"},
		{"/vouchers?category=", http.StatusBadRequest, "invalid_request"},
		{"/vouchers?cursor=1000", http.StatusBadRequest, "invalid_request"},
		{"/vouchers?cursor=0_00000000-0000-4000-8000-000000000011", http.StatusBadRequest, "invalid_request"},
		{"/vouchers?cursor=1000_x", http.StatusBadRequest, "invalid_request"},
		{"/vouchers/not-a-uuid", http.StatusNotFound, "voucher_not_found"},
	}
	for _, test := range tests {
		t.Run(test.path, func(t *testing.T) {
			res := httptest.NewRecorder()
			router.ServeHTTP(res, httptest.NewRequest(http.MethodGet, test.path, nil))
			assert.Equal(t, test.status, res.Code)
			assert.JSONEq(t, `{"code":"`+test.code+`"}`, res.Body.String())
		})
	}
}
