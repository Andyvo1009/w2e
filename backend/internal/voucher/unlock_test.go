package voucher

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

// walk sets the steps that a phone read for the user on a day, counted from today in Vietnam.
func walk(t *testing.T, pool *pgxpool.Pool, userID string, day int, steps, manual int32) {
	t.Helper()
	_, err := pool.Exec(t.Context(), `
		INSERT INTO step_reports (user_id, day, source, device_id, steps, manual_steps, observed_at)
		VALUES ($1, (NOW() AT TIME ZONE 'Asia/Ho_Chi_Minh')::date + $2::integer, 'healthkit', '11111111-1111-4111-8111-111111111111', $3, $4, NOW())
		ON CONFLICT (user_id, day, source, device_id) DO UPDATE SET steps = EXCLUDED.steps, manual_steps = EXCLUDED.manual_steps
	`, userID, day, steps, manual)
	require.NoError(t, err)
}

func TestVoucherUnlockedByWalking(t *testing.T) {
	pool := testPool(t)
	partnerID := createPartner(t, pool)
	id := createCampaign(t, pool, partnerID, campaign{category: CategoryCoffee, price: 100, codes: make([]bool, 3), steps: 5_000})
	open := createCampaign(t, pool, partnerID, campaign{category: CategoryCoffee, price: 100, codes: make([]bool, 1)})
	walker := createWalker(t, pool, 250)
	router, token := signedInRouter(t, pool, walker)
	call := func(method, path, body string, status int) string {
		t.Helper()
		req := httptest.NewRequest(method, path, strings.NewReader(body))
		req.Header.Set("Authorization", "Bearer "+token)
		res := httptest.NewRecorder()
		router.ServeHTTP(res, req)
		require.Equalf(t, status, res.Code, "%s: %s", path, res.Body)
		return res.Body.String()
	}
	redemption := func() string {
		return `{"voucher_id":"` + id + `","points_price":100,"idempotency_key":"` + newKey(t, pool) + `"}`
	}

	// The campaign started yesterday, so the day before does not count and all of yesterday does.
	walk(t, pool, walker, -2, 9_000, 0)
	walk(t, pool, walker, -1, 4_000, 0)
	walk(t, pool, walker, 0, 1_500, 501)
	got := call(http.MethodGet, "/vouchers/"+id, "", http.StatusOK)
	assert.Contains(t, got, `"unlock":{"required_steps":5000,"steps":4999,"first_day":"`)
	assert.JSONEq(t, `{"code":"steps_required"}`, call(http.MethodPost, "/redemptions", redemption(), http.StatusConflict))
	requireState(t, pool, walker, 250, 0)
	requireAssigned(t, pool, id, 0)
	assert.Contains(t, call(http.MethodGet, "/vouchers/"+open, "", http.StatusOK), `"unlock":null`)

	walk(t, pool, walker, 0, 1_500, 500)
	first := redemption()
	outcome := call(http.MethodPost, "/redemptions", first, http.StatusOK)
	requireState(t, pool, walker, 150, 1)

	walk(t, pool, walker, 0, 0, 0)
	assert.JSONEq(t, outcome, call(http.MethodPost, "/redemptions", first, http.StatusOK), "a retry should return the original after a correction")
	assert.JSONEq(t, `{"code":"steps_required"}`, call(http.MethodPost, "/redemptions", redemption(), http.StatusConflict))
	requireState(t, pool, walker, 150, 1)

	// The steps come on top of the points, never instead of them.
	poor := createWalker(t, pool, 99)
	walk(t, pool, poor, 0, 5_000, 0)
	_, err := newService(pool).Redeem(t.Context(), poor, RedeemRequest{VoucherID: id, PointsPrice: 100, IdempotencyKey: newKey(t, pool)})
	assert.ErrorIs(t, err, ErrInsufficientPoints)
}
