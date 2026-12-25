package voucher

import (
	"context"
	"errors"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/Andyvo1009/w2e/backend/internal/wallet"
	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

// createWalker adds a user with points. Call it after createPartner, so cleanup
// removes the user's redemptions before the codes they use.
func createWalker(t *testing.T, pool *pgxpool.Pool, points int32) string {
	t.Helper()
	var id string
	require.NoError(t, pool.QueryRow(t.Context(), "INSERT INTO users (id) VALUES (gen_random_uuid()) RETURNING id::text").Scan(&id))
	t.Cleanup(func() {
		_, err := pool.Exec(context.Background(), "DELETE FROM users WHERE id = $1", id)
		assert.NoError(t, err)
	})
	if points > 0 {
		_, err := wallet.NewService(wallet.NewPostgresRepo(pool)).Post(t.Context(), id, wallet.Entry{
			Kind: wallet.KindCredit, Amount: points, Reason: wallet.ReasonDailyAward, Reference: "2026-12-22", IdempotencyKey: "award",
		})
		require.NoError(t, err)
	}
	return id
}

func newKey(t *testing.T, pool *pgxpool.Pool) string {
	t.Helper()
	var key string
	require.NoError(t, pool.QueryRow(t.Context(), "SELECT gen_random_uuid()::text").Scan(&key))
	return key
}

// requireState checks a user's balance, that it matches the ledger, and how many
// redemptions and debits the user has.
func requireState(t *testing.T, pool *pgxpool.Pool, userID string, balance, redemptions int) {
	t.Helper()
	var gotBalance, sum, gotRedemptions, debits int
	require.NoError(t, pool.QueryRow(t.Context(), `
		SELECT COALESCE((SELECT balance FROM wallets WHERE user_id = $1), 0),
			(SELECT COALESCE(SUM(amount), 0) FROM points_ledger_entries WHERE user_id = $1),
			(SELECT COUNT(*) FROM voucher_redemptions WHERE user_id = $1),
			(SELECT COUNT(*) FROM points_ledger_entries WHERE user_id = $1 AND reason = 'redemption')
	`, userID).Scan(&gotBalance, &sum, &gotRedemptions, &debits))
	assert.Equal(t, balance, gotBalance, "balance")
	assert.Equal(t, balance, sum, "ledger sum")
	assert.Equal(t, redemptions, gotRedemptions, "redemptions")
	assert.Equal(t, redemptions, debits, "every redemption should have one debit")
}

func requireAssigned(t *testing.T, pool *pgxpool.Pool, campaignID string, assigned int) {
	t.Helper()
	var got int
	require.NoError(t, pool.QueryRow(t.Context(),
		"SELECT COUNT(*) FROM voucher_codes WHERE campaign_id = $1 AND assigned_at IS NOT NULL", campaignID).Scan(&got))
	assert.Equal(t, assigned, got, "assigned codes")
}

func newService(pool *pgxpool.Pool) *Service {
	return NewService(NewPostgresRepo(pool), wallet.NewService(wallet.NewPostgresRepo(pool)))
}

func TestRedeemAndRetry(t *testing.T) {
	pool := testPool(t)
	service := newService(pool)
	partnerID := createPartner(t, pool)
	id := createCampaign(t, pool, partnerID, campaign{category: CategoryCoffee, price: 100, codes: []bool{true, false}})
	walker, other := createWalker(t, pool, 250), createWalker(t, pool, 250)
	request := RedeemRequest{VoucherID: id, PointsPrice: 100, IdempotencyKey: newKey(t, pool)}

	first, err := service.Redeem(t.Context(), walker, request)
	require.NoError(t, err)
	assert.Equal(t, "CODE-1", first.Code, "an assigned code should never be handed out again")
	assert.Equal(t, id, first.VoucherID)
	assert.EqualValues(t, 100, first.PointsPrice)
	assert.WithinDuration(t, time.Now(), first.RedeemedAt, time.Minute)
	assert.Equal(t, 30*24*time.Hour, first.ExpiresAt.Sub(first.RedeemedAt))
	requireState(t, pool, walker, 150, 1)

	// The original outcome must survive later campaign changes.
	_, err = pool.Exec(t.Context(), "UPDATE voucher_campaigns SET active = FALSE, points_price = 999, valid_days = 1 WHERE id = $1", id)
	require.NoError(t, err)
	retry, err := service.Redeem(t.Context(), walker, request)
	require.NoError(t, err)
	assert.Equal(t, first, retry)
	requireState(t, pool, walker, 150, 1)
	requireAssigned(t, pool, id, 2)

	changed := request
	changed.PointsPrice = 999
	_, err = service.Redeem(t.Context(), walker, changed)
	assert.ErrorIs(t, err, ErrIdempotencyConflict)
	changed = request
	changed.VoucherID = createCampaign(t, pool, partnerID, campaign{category: CategoryFood, price: 100, codes: []bool{false}})
	_, err = service.Redeem(t.Context(), walker, changed)
	assert.ErrorIs(t, err, ErrIdempotencyConflict)

	// Keys belong to one user, so another user's key reveals nothing.
	_, err = service.Redeem(t.Context(), other, request)
	assert.ErrorIs(t, err, ErrNotFound)
	requireState(t, pool, other, 250, 0)
}

func TestRedeemRejections(t *testing.T) {
	pool := testPool(t)
	service := newService(pool)
	partnerID := createPartner(t, pool)
	tests := []struct {
		name     string
		campaign campaign
		points   int32
		price    int32
		want     error
	}{
		{"inactive", campaign{inactive: true, codes: []bool{false}}, 100, 100, ErrNotFound},
		{"not started", campaign{startsIn: "1 hour", codes: []bool{false}}, 100, 100, ErrNotFound},
		{"ended", campaign{ends: "-1 hour", codes: []bool{false}}, 100, 100, ErrNotFound},
		{"price changed", campaign{codes: []bool{false}}, 100, 90, ErrPriceChanged},
		{"one point short", campaign{codes: []bool{false}}, 99, 100, ErrInsufficientPoints},
		{"empty wallet", campaign{codes: []bool{false}}, 0, 100, ErrInsufficientPoints},
		{"sold out", campaign{codes: []bool{true}}, 100, 100, ErrSoldOut},
		{"no codes", campaign{}, 100, 100, ErrSoldOut},
	}
	for _, test := range tests {
		t.Run(test.name, func(t *testing.T) {
			test.campaign.category, test.campaign.price = CategoryCoffee, 100
			id := createCampaign(t, pool, partnerID, test.campaign)
			walker := createWalker(t, pool, test.points)
			_, err := service.Redeem(t.Context(), walker, RedeemRequest{VoucherID: id, PointsPrice: test.price, IdempotencyKey: newKey(t, pool)})
			assert.ErrorIs(t, err, test.want)
			requireState(t, pool, walker, int(test.points), 0)
		})
	}
}

// failingLedger fails after the code is assigned and the redemption is recorded.
type failingLedger struct{ *wallet.Service }

var errLedger = errors.New("ledger failed")

func (failingLedger) PostTx(context.Context, pgx.Tx, string, wallet.Entry) (wallet.Posted, error) {
	return wallet.Posted{}, errLedger
}

func TestFailedDebitRollsBackAndCanBeRetried(t *testing.T) {
	pool := testPool(t)
	partnerID := createPartner(t, pool)
	id := createCampaign(t, pool, partnerID, campaign{category: CategoryCoffee, price: 100, codes: []bool{false}})
	walker := createWalker(t, pool, 100)
	request := RedeemRequest{VoucherID: id, PointsPrice: 100, IdempotencyKey: newKey(t, pool)}

	failing := NewService(NewPostgresRepo(pool), failingLedger{wallet.NewService(wallet.NewPostgresRepo(pool))})
	redemption, err := failing.Redeem(t.Context(), walker, request)
	require.ErrorIs(t, err, errLedger)
	assert.Empty(t, redemption, "a failed redemption should not reveal its code")
	requireState(t, pool, walker, 100, 0)
	requireAssigned(t, pool, id, 0)

	_, err = newService(pool).Redeem(t.Context(), walker, request)
	require.NoError(t, err)
	requireState(t, pool, walker, 0, 1)
	requireAssigned(t, pool, id, 1)
}

type outcome struct {
	redemption Redemption
	err        error
}

// redeemTogether starts every redemption at the same moment.
func redeemTogether(t *testing.T, service *Service, count int, request func(i int) (string, RedeemRequest)) []outcome {
	t.Helper()
	outcomes := make([]outcome, count)
	start := make(chan struct{})
	var group sync.WaitGroup
	for i := range count {
		userID, r := request(i)
		group.Go(func() {
			<-start
			outcomes[i].redemption, outcomes[i].err = service.Redeem(t.Context(), userID, r)
		})
	}
	close(start)
	group.Wait()
	return outcomes
}

func TestConcurrentUsersCannotOversell(t *testing.T) {
	pool := testPool(t)
	partnerID := createPartner(t, pool)
	id := createCampaign(t, pool, partnerID, campaign{category: CategoryCoffee, price: 100, codes: make([]bool, 3)})
	walkers := make([]string, 20)
	for i := range walkers {
		walkers[i] = createWalker(t, pool, 100)
	}
	outcomes := redeemTogether(t, newService(pool), len(walkers), func(i int) (string, RedeemRequest) {
		return walkers[i], RedeemRequest{VoucherID: id, PointsPrice: 100, IdempotencyKey: newKey(t, pool)}
	})
	codes := map[string]bool{}
	for i, outcome := range outcomes {
		if outcome.err == nil {
			codes[outcome.redemption.Code] = true
			requireState(t, pool, walkers[i], 0, 1)
			continue
		}
		assert.ErrorIs(t, outcome.err, ErrSoldOut)
		requireState(t, pool, walkers[i], 100, 0)
	}
	assert.Len(t, codes, 3, "every code should go to exactly one user")
	requireAssigned(t, pool, id, 3)
}

func TestConcurrentRedemptionsCannotDoubleSpend(t *testing.T) {
	pool := testPool(t)
	partnerID := createPartner(t, pool)
	// Two campaigns, so only the wallet can stop the second redemption.
	ids := []string{
		createCampaign(t, pool, partnerID, campaign{category: CategoryCoffee, price: 100, codes: make([]bool, 10)}),
		createCampaign(t, pool, partnerID, campaign{category: CategoryFood, price: 100, codes: make([]bool, 10)}),
	}
	walker := createWalker(t, pool, 250)
	outcomes := redeemTogether(t, newService(pool), 12, func(i int) (string, RedeemRequest) {
		return walker, RedeemRequest{VoucherID: ids[i%2], PointsPrice: 100, IdempotencyKey: newKey(t, pool)}
	})
	succeeded := 0
	for _, outcome := range outcomes {
		if outcome.err == nil {
			succeeded++
			continue
		}
		assert.ErrorIs(t, outcome.err, ErrInsufficientPoints)
	}
	assert.Equal(t, 2, succeeded)
	requireState(t, pool, walker, 50, 2)
}

func TestConcurrentRetriesReturnTheOriginal(t *testing.T) {
	pool := testPool(t)
	partnerID := createPartner(t, pool)
	// Points for two and a single code: a retry must not see "sold out".
	id := createCampaign(t, pool, partnerID, campaign{category: CategoryCoffee, price: 100, codes: []bool{false}})
	walker := createWalker(t, pool, 200)
	request := RedeemRequest{VoucherID: id, PointsPrice: 100, IdempotencyKey: newKey(t, pool)}
	outcomes := redeemTogether(t, newService(pool), 10, func(int) (string, RedeemRequest) { return walker, request })
	for _, outcome := range outcomes {
		require.NoError(t, outcome.err)
		assert.Equal(t, outcomes[0].redemption, outcome.redemption)
	}
	requireState(t, pool, walker, 100, 1)
}

func TestRedemptionLimit(t *testing.T) {
	pool := testPool(t)
	service := newService(pool)
	partnerID := createPartner(t, pool)
	id := createCampaign(t, pool, partnerID, campaign{category: CategoryCoffee, price: 100, codes: make([]bool, 6), limit: 2})
	unlimited := createCampaign(t, pool, partnerID, campaign{category: CategoryFood, price: 100, codes: make([]bool, 3)})
	walker, other := createWalker(t, pool, 1000), createWalker(t, pool, 100)
	redeem := func(userID, voucherID string) (RedeemRequest, error) {
		t.Helper()
		request := RedeemRequest{VoucherID: voucherID, PointsPrice: 100, IdempotencyKey: newKey(t, pool)}
		_, err := service.Redeem(t.Context(), userID, request)
		return request, err
	}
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

	first, err := redeem(walker, id)
	require.NoError(t, err)
	_, err = redeem(walker, id)
	require.NoError(t, err)
	_, err = redeem(walker, id)
	require.ErrorIs(t, err, ErrLimitReached)
	requireState(t, pool, walker, 800, 2)
	_, err = service.Redeem(t.Context(), walker, first)
	require.NoError(t, err, "a retry should return the original redemption at the limit")
	requireState(t, pool, walker, 800, 2)

	// Neither another user nor another campaign counts towards the limit.
	_, err = redeem(other, id)
	require.NoError(t, err)
	for range 3 {
		_, err = redeem(walker, unlimited)
		require.NoError(t, err)
	}
	requireState(t, pool, walker, 500, 5)

	body := `{"voucher_id":"` + id + `","points_price":100,"idempotency_key":"` + newKey(t, pool) + `"}`
	assert.JSONEq(t, `{"code":"redemption_limit_reached"}`, call(http.MethodPost, "/redemptions", body, http.StatusConflict))
	got := call(http.MethodGet, "/vouchers/"+id, "", http.StatusOK)
	assert.Contains(t, got, `"limit_per_user":2,"redeemed_count":2`)
	got = call(http.MethodGet, "/vouchers/"+unlimited, "", http.StatusOK)
	assert.Contains(t, got, `"limit_per_user":null,"redeemed_count":3`)

	// A lowered limit only blocks further redemptions, and a raised one allows them.
	setLimit := func(limit int) {
		t.Helper()
		_, err := pool.Exec(t.Context(), "UPDATE voucher_campaigns SET limit_per_user = $2 WHERE id = $1", id, limit)
		require.NoError(t, err)
	}
	setLimit(1)
	_, err = redeem(walker, id)
	require.ErrorIs(t, err, ErrLimitReached)
	_, err = service.Redeem(t.Context(), walker, first)
	require.NoError(t, err)
	requireState(t, pool, walker, 500, 5)
	setLimit(3)
	_, err = redeem(walker, id)
	require.NoError(t, err)
	requireState(t, pool, walker, 400, 6)
}

func TestConcurrentRedemptionsCannotExceedTheLimit(t *testing.T) {
	pool := testPool(t)
	partnerID := createPartner(t, pool)
	// Points and codes for every request, so only the limit can stop them.
	id := createCampaign(t, pool, partnerID, campaign{category: CategoryCoffee, price: 100, codes: make([]bool, 12), limit: 1})
	walker := createWalker(t, pool, 1200)
	keys := make([]string, 12)
	for i := range keys {
		keys[i] = newKey(t, pool)
	}

	// Holding the wallet until several redemptions wait for it makes them overlap.
	holder, err := pool.Begin(t.Context())
	require.NoError(t, err)
	defer func() { _ = holder.Rollback(context.Background()) }()
	_, err = wallet.NewService(wallet.NewPostgresRepo(pool)).LockTx(t.Context(), holder, walker)
	require.NoError(t, err)
	var outcomes []outcome
	var group sync.WaitGroup
	group.Go(func() {
		outcomes = redeemTogether(t, newService(pool), len(keys), func(i int) (string, RedeemRequest) {
			return walker, RedeemRequest{VoucherID: id, PointsPrice: 100, IdempotencyKey: keys[i]}
		})
	})
	require.Eventually(t, func() bool {
		// A transaction keeps seeing the same activity until it clears its snapshot.
		if _, err := holder.Exec(t.Context(), "SELECT pg_stat_clear_snapshot()"); err != nil {
			return false
		}
		var waiting int
		err := holder.QueryRow(t.Context(), `
			SELECT COUNT(*) FROM pg_stat_activity
			WHERE datname = current_database() AND wait_event_type = 'Lock' AND query LIKE '%wallets%'
		`).Scan(&waiting)
		return err == nil && waiting >= 3
	}, 10*time.Second, 20*time.Millisecond)
	require.NoError(t, holder.Commit(t.Context()))
	group.Wait()

	succeeded := 0
	for _, outcome := range outcomes {
		if outcome.err == nil {
			succeeded++
			continue
		}
		assert.ErrorIs(t, outcome.err, ErrLimitReached)
	}
	assert.Equal(t, 1, succeeded)
	requireState(t, pool, walker, 1100, 1)
	requireAssigned(t, pool, id, 1)
}

func TestRedeemRejectsInvalidRequests(t *testing.T) {
	router := chi.NewRouter()
	NewHandler(NewService(nil, nil)).Register(router)
	const id = "00000000-0000-4000-8000-000000000011"
	for name, body := range map[string]string{
		"empty":           ``,
		"no key":          `{"voucher_id":"` + id + `","points_price":100}`,
		"bad key":         `{"voucher_id":"` + id + `","points_price":100,"idempotency_key":"again"}`,
		"bad voucher":     `{"voucher_id":"11","points_price":100,"idempotency_key":"` + id + `"}`,
		"no price":        `{"voucher_id":"` + id + `","idempotency_key":"` + id + `"}`,
		"negative price":  `{"voucher_id":"` + id + `","points_price":-100,"idempotency_key":"` + id + `"}`,
		"client-set user": `{"voucher_id":"` + id + `","points_price":100,"idempotency_key":"` + id + `","user_id":"` + id + `"}`,
	} {
		t.Run(name, func(t *testing.T) {
			res := httptest.NewRecorder()
			router.ServeHTTP(res, httptest.NewRequest(http.MethodPost, "/redemptions", strings.NewReader(body)))
			assert.Equal(t, http.StatusBadRequest, res.Code)
			assert.JSONEq(t, `{"code":"invalid_request"}`, res.Body.String())
		})
	}
}
