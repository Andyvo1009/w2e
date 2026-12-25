package admin

import (
	"bytes"
	"context"
	"mime/multipart"
	"net/http"
	"net/http/httptest"
	"net/url"
	"os"
	"regexp"
	"strings"
	"testing"
	"time"
	"uuid"

	"github.com/Andyvo1009/w2e/backend/internal/activity"
	"github.com/Andyvo1009/w2e/backend/internal/analytics"
	"github.com/Andyvo1009/w2e/backend/internal/auth/repository"
	"github.com/Andyvo1009/w2e/backend/internal/auth/service"
	"github.com/Andyvo1009/w2e/backend/internal/earning"
	"github.com/Andyvo1009/w2e/backend/internal/recording"
	"github.com/Andyvo1009/w2e/backend/internal/voucher"
	"github.com/Andyvo1009/w2e/backend/internal/wallet"
	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

type site struct {
	t          *testing.T
	pool       *pgxpool.Pool
	router     http.Handler
	vouchers   *voucher.Service
	recordings *recording.Service
	subject    string // the Google account that the test verifier accepts
	cookie     *http.Cookie
}

func newSite(t *testing.T) *site {
	t.Helper()
	databaseURL := os.Getenv("AUTH_TEST_DATABASE_URL")
	if databaseURL == "" {
		t.Skip("set AUTH_TEST_DATABASE_URL to a migrated test database")
	}
	pool, err := pgxpool.New(t.Context(), databaseURL)
	require.NoError(t, err)
	t.Cleanup(pool.Close)

	s := &site{t: t, pool: pool, subject: uuid.New().String(), vouchers: voucher.NewService(voucher.NewPostgresRepo(pool), nil)}
	verify := func(_ context.Context, token string) (service.GoogleIdentity, error) {
		if token != "good" {
			return service.GoogleIdentity{}, service.ErrInvalidIdentity
		}
		return service.GoogleIdentity{Subject: s.subject, Email: "operator@example.com"}, nil
	}
	auth := service.New(repository.New(pool), strings.Repeat("t", 32), verify)
	walletService := wallet.NewService(wallet.NewPostgresRepo(pool))
	earningService := earning.NewService(earning.NewPostgresRepo(pool), walletService)
	activityService, err := activity.NewService(activity.NewPostgresRepo(pool), auth, earningService)
	require.NoError(t, err)
	analyticsService, err := analytics.NewService(analytics.NewPostgresRepo(pool))
	require.NoError(t, err)
	s.recordings = recording.NewService(recording.NewPostgresRepo(pool), activityService)
	handler, err := NewHandler(Services{
		Auth: auth, Vouchers: s.vouchers, Activity: activityService, Wallet: walletService, Earning: earningService,
		Analytics: analyticsService, Recordings: s.recordings,
	}, "client-id")
	require.NoError(t, err)
	router := chi.NewRouter()
	handler.Register(router)
	s.router = router
	t.Cleanup(func() {
		_, err := pool.Exec(context.Background(), "DELETE FROM users WHERE id IN (SELECT user_id FROM auth_identities WHERE provider_user_id = $1)", s.subject)
		assert.NoError(t, err)
	})
	return s
}

func (s *site) send(req *http.Request, status int) *httptest.ResponseRecorder {
	s.t.Helper()
	if s.cookie != nil {
		req.AddCookie(s.cookie)
	}
	res := httptest.NewRecorder()
	s.router.ServeHTTP(res, req)
	require.Equalf(s.t, status, res.Code, "%s %s: %s", req.Method, req.URL, res.Body)
	return res
}

func (s *site) get(path string, status int) string {
	s.t.Helper()
	return s.send(httptest.NewRequest(http.MethodGet, path, nil), status).Body.String()
}

func formRequest(path string, form url.Values) *http.Request {
	req := httptest.NewRequest(http.MethodPost, path, strings.NewReader(form.Encode()))
	req.Header.Set("Content-Type", "application/x-www-form-urlencoded")
	req.Header.Set("Sec-Fetch-Site", "same-origin")
	return req
}

func (s *site) post(path string, form url.Values, status int) *httptest.ResponseRecorder {
	s.t.Helper()
	return s.send(formRequest(path, form), status)
}

func (s *site) googleSignIn(credential string, status int) *httptest.ResponseRecorder {
	s.t.Helper()
	req := formRequest("/admin/login/google", url.Values{"credential": {credential}, "g_csrf_token": {"csrf"}})
	req.Header.Set("Sec-Fetch-Site", "cross-site")
	req.AddCookie(&http.Cookie{Name: "g_csrf_token", Value: "csrf"})
	return s.send(req, status)
}

func (s *site) setRole(role string) {
	s.t.Helper()
	_, err := s.pool.Exec(s.t.Context(), "UPDATE users SET role = $2 WHERE id IN (SELECT user_id FROM auth_identities WHERE provider_user_id = $1)", s.subject, role)
	require.NoError(s.t, err)
}

func (s *site) sessions() (count int, longest time.Duration) {
	s.t.Helper()
	var seconds float64
	require.NoError(s.t, s.pool.QueryRow(s.t.Context(), `
		SELECT COUNT(*), COALESCE(EXTRACT(EPOCH FROM MAX(expires_at) - NOW()), 0)::float8
		FROM auth_sessions WHERE user_id IN (SELECT user_id FROM auth_identities WHERE provider_user_id = $1)
	`, s.subject).Scan(&count, &seconds))
	return count, time.Duration(seconds * float64(time.Second))
}

// signInOperator leaves the site signed in.
func (s *site) signInOperator() {
	s.t.Helper()
	s.googleSignIn("good", http.StatusForbidden) // creates the account as a customer
	s.setRole("operator")
	s.cookie = s.googleSignIn("good", http.StatusSeeOther).Result().Cookies()[0]
}

func TestSignIn(t *testing.T) {
	s := newSite(t)
	for _, path := range []string{"/admin/", "/admin/campaigns", "/admin/campaigns/new", "/admin/partners"} {
		res := s.send(httptest.NewRequest(http.MethodGet, path, nil), http.StatusSeeOther)
		assert.Equal(t, "/admin/login", res.Header().Get("Location"))
	}
	assert.Contains(t, s.get("/admin/login", http.StatusOK), `data-login_uri="https://example.com/admin/login/google"`)

	s.googleSignIn("bad", http.StatusUnauthorized)
	res := s.googleSignIn("good", http.StatusForbidden)
	assert.Empty(t, res.Result().Cookies(), "customers should not get a session")
	count, _ := s.sessions()
	assert.Zero(t, count, "a refused sign-in should leave no session")

	s.signInOperator()
	assert.Equal(t, cookieName, s.cookie.Name)
	assert.True(t, s.cookie.HttpOnly && s.cookie.Secure && s.cookie.SameSite == http.SameSiteLaxMode && s.cookie.Path == "/admin")
	count, longest := s.sessions()
	assert.Equal(t, 1, count)
	assert.LessOrEqual(t, longest, service.OperatorSessionTTL)
	assert.Contains(t, s.get("/admin/campaigns", http.StatusOK), "operator@example.com")

	s.setRole("customer")
	res = s.send(httptest.NewRequest(http.MethodGet, "/admin/campaigns", nil), http.StatusSeeOther)
	assert.Equal(t, "/admin/login?notice=forbidden", res.Header().Get("Location"), "revoked access should apply at once")
	s.setRole("operator")

	s.post("/admin/logout", nil, http.StatusSeeOther)
	res = s.send(httptest.NewRequest(http.MethodGet, "/admin/campaigns", nil), http.StatusSeeOther)
	assert.Equal(t, "/admin/login?notice=expired", res.Header().Get("Location"), "a signed-out cookie should stop working")
}

func TestPasswordSignIn(t *testing.T) {
	s := newSite(t)
	body := s.post("/admin/login", url.Values{"email": {"nobody-" + s.subject + `"><b>@example.com`}, "password": {strings.Repeat("x", 20)}}, http.StatusUnauthorized).Body.String()
	assert.Contains(t, body, "Email hoặc mật khẩu không đúng.")
	assert.NotContains(t, body, `"><b>`)
	assert.NotContains(t, body, strings.Repeat("x", 20), "the password should not be echoed")
}

func TestCrossSiteRequestsAreRefused(t *testing.T) {
	s := newSite(t)
	s.signInOperator()
	for _, path := range []string{"/admin/partners", "/admin/logout", "/admin/login"} {
		req := formRequest(path, url.Values{"name": {"x"}})
		req.Header.Set("Sec-Fetch-Site", "cross-site")
		s.send(req, http.StatusForbidden)
	}
	req := formRequest("/admin/login/google", url.Values{"credential": {"good"}, "g_csrf_token": {"other"}})
	req.AddCookie(&http.Cookie{Name: "g_csrf_token", Value: "csrf"})
	s.send(req, http.StatusForbidden)
	s.post("/admin/login/google", url.Values{"credential": {"good"}, "g_csrf_token": {""}}, http.StatusForbidden)
	s.get("/admin/partners", http.StatusOK)
}

func TestManageInventory(t *testing.T) {
	ctx := t.Context()
	s := newSite(t)
	s.signInOperator()
	partnerID, id := uuid.New().String(), uuid.New().String()
	name := "<b>Quán</b> " + partnerID
	t.Cleanup(func() {
		for _, query := range []string{
			"DELETE FROM voucher_codes WHERE campaign_id IN (SELECT id FROM voucher_campaigns WHERE partner_id = $1)",
			"DELETE FROM voucher_campaigns WHERE partner_id = $1",
			"DELETE FROM partners WHERE id = $1",
		} {
			_, err := s.pool.Exec(context.Background(), query, partnerID)
			assert.NoError(t, err)
		}
	})

	s.post("/admin/partners", url.Values{"id": {partnerID}, "name": {name}}, http.StatusSeeOther)
	s.post("/admin/partners", url.Values{"id": {uuid.New().String()}, "name": {name}}, http.StatusConflict)
	page := s.get("/admin/partners", http.StatusOK)
	assert.NotContains(t, page, "<b>Quán</b>", "names should be escaped")
	assert.Contains(t, page, "&lt;b&gt;Quán&lt;/b&gt;")

	form := url.Values{
		"id": {id}, "partner_id": {partnerID}, "title": {"Giảm 30.000đ"}, "category": {"coffee"}, "points_price": {"abc"},
		"terms": {"Một đồ uống"}, "valid_days": {"30"}, "starts_at": {"2026-12-01T08:00"}, "ends_at": {"not a date"},
		"unit_cost_vnd": {"20 nghìn"}, "limit_per_user": {"một"},
	}
	assert.Regexp(t, `name="limit_per_user"[^>]* value="1"`, s.get("/admin/campaigns/new", http.StatusOK), "a new campaign should suggest a limit")
	rejected := s.post("/admin/campaigns", form, http.StatusUnprocessableEntity).Body.String()
	assert.Contains(t, rejected, fieldErrors[voucher.FieldPointsPrice])
	assert.Contains(t, rejected, fieldErrors[voucher.FieldEndsAt])
	assert.Contains(t, rejected, fieldErrors[voucher.FieldUnitCost])
	assert.Contains(t, rejected, fieldErrors[voucher.FieldUserLimit])
	assert.Contains(t, rejected, `value="Giảm 30.000đ"`, "a rejected form should keep its values")

	form.Set("points_price", "1000")
	form.Set("unit_cost_vnd", "20.000")
	form.Set("limit_per_user", "2")
	form.Del("ends_at")
	path := "/admin/campaigns/" + id
	created := s.post("/admin/campaigns", form, http.StatusSeeOther)
	assert.Equal(t, path+"?notice=created", created.Header().Get("Location"))
	campaign, err := s.vouchers.Campaign(ctx, id)
	require.NoError(t, err)
	assert.True(t, campaign.StartsAt.Equal(time.Date(2026, 12, 1, 1, 0, 0, 0, time.UTC)), "times should be read as Vietnam time")
	require.NotNil(t, campaign.UnitCostVND)
	assert.EqualValues(t, 20_000, *campaign.UnitCostVND, "thousands separators should be accepted")
	assert.Contains(t, s.get(path, http.StatusOK), `value="2026-12-01T08:00"`)

	upload := func(pasted, file string, status int) *httptest.ResponseRecorder {
		t.Helper()
		var body bytes.Buffer
		writer := multipart.NewWriter(&body)
		require.NoError(t, writer.WriteField("codes", pasted))
		part, err := writer.CreateFormFile("file", "codes.csv")
		require.NoError(t, err)
		_, err = part.Write([]byte(file))
		require.NoError(t, err)
		require.NoError(t, writer.Close())
		req := httptest.NewRequest(http.MethodPost, path+"/codes", &body)
		req.Header.Set("Content-Type", writer.FormDataContentType())
		return s.send(req, status)
	}
	assert.Contains(t, upload("SECRET-1", "SECRET-2", http.StatusUnprocessableEntity).Body.String(), "không dùng cả hai")
	assert.Contains(t, upload("", "SECRET-1\nSECRET-2,5", http.StatusUnprocessableEntity).Body.String(), "Kiểm tra dòng 2.")
	assert.Contains(t, upload("", "", http.StatusUnprocessableEntity).Body.String(), "Dán mã hoặc chọn tệp")
	location := upload("", "SECRET-1\r\nSECRET-2\r\nSECRET-1", http.StatusSeeOther).Header().Get("Location")
	assert.NotContains(t, location, "SECRET")
	page = s.get(location, http.StatusOK)
	assert.Contains(t, page, "Đã thêm 2 mã. Bỏ qua 1 mã trùng.")
	assert.NotContains(t, page, "SECRET", "saved codes should never be shown")
	assert.Regexp(t, regexp.MustCompile(`Còn lại</dt><dd>2<`), page)

	_, err = s.vouchers.Get(ctx, uuid.New().String(), id)
	assert.ErrorIs(t, err, voucher.ErrNotFound)
	s.post(path+"/active", url.Values{"active": {"true"}}, http.StatusSeeOther)
	visible, err := s.vouchers.Get(ctx, uuid.New().String(), id)
	require.NoError(t, err)
	assert.True(t, visible.Available)
	form.Set("points_price", "1500")
	s.post(path, form, http.StatusSeeOther)
	page = s.get("/admin/campaigns", http.StatusOK)
	assert.Contains(t, page, "1.500")
	assert.Contains(t, s.get(path, http.StatusOK), `name="unit_cost_vnd" inputmode="numeric" maxlength="20" value="20000"`)
	assert.Regexp(t, `name="limit_per_user"[^>]* value="2"`, s.get(path, http.StatusOK))
	form.Set("unit_cost_vnd", "")
	form.Set("limit_per_user", "")
	s.post(path, form, http.StatusSeeOther)
	campaign, err = s.vouchers.Campaign(ctx, id)
	require.NoError(t, err)
	assert.Nil(t, campaign.UnitCostVND, "an empty cost should clear it")
	assert.Nil(t, campaign.UserLimit, "an empty limit should clear it")
	s.post(path+"/active", url.Values{"active": {"false"}}, http.StatusSeeOther)
	_, err = s.vouchers.Get(ctx, uuid.New().String(), id)
	assert.ErrorIs(t, err, voucher.ErrNotFound)

	s.get("/admin/campaigns/"+uuid.New().String(), http.StatusNotFound)
	s.get("/admin/campaigns/x", http.StatusNotFound)
}

func TestStatusOf(t *testing.T) {
	now := time.Now()
	past, future := now.Add(-time.Hour), now.Add(time.Hour)
	campaign := func(active bool, starts time.Time, ends *time.Time, codes int) voucher.Campaign {
		return voucher.Campaign{Active: active, CodesLeft: codes, CampaignDetails: voucher.CampaignDetails{StartsAt: starts, EndsAt: ends}}
	}
	assert.Equal(t, "Đang tắt", statusOf(campaign(false, past, nil, 1), now).Label)
	assert.Equal(t, "Đã kết thúc", statusOf(campaign(true, past, &past, 1), now).Label)
	assert.Equal(t, "Chưa bắt đầu", statusOf(campaign(true, future, nil, 1), now).Label)
	assert.Equal(t, "Hết mã", statusOf(campaign(true, past, &future, 0), now).Label)
	assert.Equal(t, "Đang hiển thị", statusOf(campaign(true, past, &future, 1), now).Label)
}
