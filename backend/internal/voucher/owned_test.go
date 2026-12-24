package voucher

import (
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestOwnedRedemptions(t *testing.T) {
	ctx := t.Context()
	pool := testPool(t)
	partnerID := createPartner(t, pool)
	campaignID := createCampaign(t, pool, partnerID, campaign{category: CategoryCoffee, price: 100, codes: make([]bool, 4)})
	walker := createWalker(t, pool, 400)
	other := createWalker(t, pool, 0)
	service := newService(pool)

	ids := make([]string, 4)
	for i := range ids {
		redemption, err := service.Redeem(ctx, walker, RedeemRequest{VoucherID: campaignID, PointsPrice: 100, IdempotencyKey: newKey(t, pool)})
		require.NoError(t, err)
		ids[i] = redemption.ID
	}
	// Give every redemption a known time: the first has expired, and the last two
	// share a time so paging has to break the tie by ID.
	base := time.Date(2026, 12, 1, 3, 0, 0, 0, time.UTC)
	for i, offset := range []time.Duration{0, time.Hour, 2 * time.Hour, 2 * time.Hour} {
		redeemedAt := base.Add(offset)
		expiresAt := time.Now().Add(30 * 24 * time.Hour)
		if i == 0 {
			expiresAt = time.Now().Add(-time.Hour)
		}
		_, err := pool.Exec(ctx, "UPDATE voucher_redemptions SET redeemed_at = $2, expires_at = $3 WHERE id = $1", ids[i], redeemedAt, expiresAt)
		require.NoError(t, err)
	}
	// Ending the campaign must not hide what the user already redeemed.
	_, err := pool.Exec(ctx, "UPDATE voucher_campaigns SET active = FALSE WHERE id = $1", campaignID)
	require.NoError(t, err)

	var seen []OwnedRedemption
	var before *RedemptionPosition
	for pages := 0; ; pages++ {
		require.Less(t, pages, 5, "paging should end")
		page, next, err := service.Redemptions(ctx, walker, before, 1)
		require.NoError(t, err)
		require.Len(t, page, 1)
		seen = append(seen, page...)
		if next == nil {
			break
		}
		before = next
	}
	require.Len(t, seen, 4, "every redemption should be listed once")
	for i := 1; i < len(seen); i++ {
		assert.False(t, seen[i].RedeemedAt.After(seen[i-1].RedeemedAt), "redemptions should be newest first")
	}
	assert.ElementsMatch(t, ids, []string{seen[0].ID, seen[1].ID, seen[2].ID, seen[3].ID})
	assert.Equal(t, ids[0], seen[3].ID, "the oldest redemption should come last")

	oldest := seen[3]
	assert.True(t, oldest.Expired)
	assert.False(t, seen[0].Expired)
	assert.Equal(t, campaignID, oldest.VoucherID)
	assert.Equal(t, "Test partner", oldest.Partner)
	assert.Equal(t, "Test voucher", oldest.Title)
	assert.Equal(t, CategoryCoffee, oldest.Category)
	assert.Equal(t, "Test terms", oldest.Terms)
	assert.EqualValues(t, 100, oldest.PointsPrice)
	assert.NotEmpty(t, oldest.Code)

	got, err := service.Redemption(ctx, walker, ids[1])
	require.NoError(t, err)
	assert.Equal(t, ids[1], got.ID)
	assert.False(t, got.Expired)

	page, next, err := service.Redemptions(ctx, other, nil, 20)
	require.NoError(t, err)
	assert.Empty(t, page, "users should not see each other's vouchers")
	assert.Nil(t, next)
	_, err = service.Redemption(ctx, other, ids[1])
	assert.ErrorIs(t, err, ErrRedemptionNotFound, "another user's voucher should read as not found")
	_, err = service.Redemption(ctx, walker, "00000000-0000-4000-8000-000000000099")
	assert.ErrorIs(t, err, ErrRedemptionNotFound)
}

func TestOwnedCursorRoundTrip(t *testing.T) {
	position := RedemptionPosition{
		RedeemedAt: time.Date(2026, 12, 24, 1, 2, 3, 456789000, time.UTC),
		ID:         "00000000-0000-4000-8000-000000000011",
	}
	parsed, ok := parseOwnedCursor(formatOwnedCursor(position))
	require.True(t, ok)
	assert.True(t, parsed.RedeemedAt.Equal(position.RedeemedAt))
	assert.Equal(t, position.ID, parsed.ID)
}

func TestOwnedRejectsInvalidRequests(t *testing.T) {
	router := chi.NewRouter()
	NewHandler(NewService(nil, nil)).Register(router)
	const id = "00000000-0000-4000-8000-000000000011"
	for name, path := range map[string]string{
		"zero limit":        "/redemptions?limit=0",
		"large limit":       "/redemptions?limit=51",
		"text limit":        "/redemptions?limit=ten",
		"cursor without id": "/redemptions?cursor=1766538123000000",
		"cursor bad id":     "/redemptions?cursor=1766538123000000_x",
		"cursor bad time":   "/redemptions?cursor=soon_" + id,
		"cursor zero time":  "/redemptions?cursor=0_" + id,
	} {
		t.Run(name, func(t *testing.T) {
			res := httptest.NewRecorder()
			router.ServeHTTP(res, httptest.NewRequest(http.MethodGet, path, nil))
			assert.Equal(t, http.StatusBadRequest, res.Code)
			assert.JSONEq(t, `{"code":"invalid_request"}`, res.Body.String())
		})
	}

	res := httptest.NewRecorder()
	router.ServeHTTP(res, httptest.NewRequest(http.MethodGet, "/redemptions/not-an-id", nil))
	assert.Equal(t, http.StatusNotFound, res.Code)
	assert.JSONEq(t, `{"code":"redemption_not_found"}`, res.Body.String())
}
