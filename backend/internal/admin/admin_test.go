package admin

import (
	"bytes"
	"context"
	"encoding/json"
	"maps"
	"mime/multipart"
	"net/http"
	"net/http/httptest"
	"net/url"
	"os"
	"slices"
	"strings"
	"testing"
	"testing/fstest"
	"time"
	"uuid"

	"github.com/Andyvo1009/w2e/backend/internal/activity"
	"github.com/Andyvo1009/w2e/backend/internal/analytics"
	authhandler "github.com/Andyvo1009/w2e/backend/internal/auth/handler"
	"github.com/Andyvo1009/w2e/backend/internal/auth/repository"
	"github.com/Andyvo1009/w2e/backend/internal/auth/service"
	"github.com/Andyvo1009/w2e/backend/internal/challenge"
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
	handler    *Handler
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
	challengeService, err := challenge.NewService(challenge.NewPostgresRepo(pool))
	require.NoError(t, err)
	earningService := earning.NewService(earning.NewPostgresRepo(pool), walletService, challengeService)
	activityService, err := activity.NewService(activity.NewPostgresRepo(pool), auth, earningService)
	require.NoError(t, err)
	analyticsService, err := analytics.NewService(analytics.NewPostgresRepo(pool))
	require.NoError(t, err)
	s.recordings = recording.NewService(recording.NewPostgresRepo(pool), activityService)
	handler := NewHandler(Services{
		Auth: auth, Vouchers: s.vouchers, Activity: activityService, Wallet: walletService, Earning: earningService, Challenges: challengeService,
		Analytics: analyticsService, Recordings: s.recordings,
	}, "client-id", fstest.MapFS{
		"index.html":           {Data: []byte("<!doctype html><title>Dibo</title>")},
		"assets/index-abc.js":  {Data: []byte("export {}")},
		"assets/index-abc.css": {Data: []byte("main{}")},
	})
	s.handler = handler
	router := chi.NewRouter()
	router.Route("/api/v1", func(r chi.Router) {
		handler.RegisterAPI(r, authhandler.New(auth, false, nil, nil), activity.NewHandler(activityService).RegisterAdmin)
	})
	handler.Register(router)
	s.router = router
	t.Cleanup(func() {
		_, err := pool.Exec(context.Background(), "DELETE FROM users WHERE id IN (SELECT user_id FROM auth_identities WHERE provider_user_id = $1)", s.subject)
		assert.NoError(t, err)
	})
	return s
}

const api = "/api/v1/admin"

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

// read decodes the answer to a successful GET.
func read[T any](s *site, path string) T {
	s.t.Helper()
	var result T
	require.NoError(s.t, json.Unmarshal([]byte(s.get(path, http.StatusOK)), &result))
	return result
}

// jsonRequest is what the app sends from its own pages.
func jsonRequest(method, path, body string) *http.Request {
	req := httptest.NewRequest(method, path, strings.NewReader(body))
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("Sec-Fetch-Site", "same-origin")
	return req
}

func (s *site) change(method, path string, body any, status int) string {
	s.t.Helper()
	content, err := json.Marshal(body)
	require.NoError(s.t, err)
	return s.send(jsonRequest(method, path, string(content)), status).Body.String()
}

type object = map[string]any

func (s *site) googleSignIn(credential, csrf string) *httptest.ResponseRecorder {
	s.t.Helper()
	form := url.Values{"credential": {credential}, "g_csrf_token": {csrf}}
	req := httptest.NewRequest(http.MethodPost, "/admin/login/google", strings.NewReader(form.Encode()))
	req.Header.Set("Content-Type", "application/x-www-form-urlencoded")
	req.Header.Set("Sec-Fetch-Site", "cross-site")
	req.AddCookie(&http.Cookie{Name: "g_csrf_token", Value: "csrf"})
	return s.send(req, http.StatusSeeOther)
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
	s.googleSignIn("good", "csrf") // creates the account as a customer
	s.setRole("operator")
	res := s.googleSignIn("good", "csrf")
	require.Equal(s.t, "/admin/campaigns", res.Header().Get("Location"))
	s.cookie = res.Result().Cookies()[0]
}

func TestEndpointsNeedAnOperator(t *testing.T) {
	s := newSite(t)
	const id = "00000000-0000-4000-8000-000000000011"
	endpoints := []struct{ method, path string }{
		{"GET", "/me"}, {"POST", "/logout"},
		{"GET", "/partners"}, {"POST", "/partners"}, {"PUT", "/partners/" + id},
		{"GET", "/campaigns"}, {"POST", "/campaigns"}, {"GET", "/campaigns/" + id}, {"PUT", "/campaigns/" + id},
		{"PUT", "/campaigns/" + id + "/active"}, {"POST", "/campaigns/" + id + "/codes"},
		{"GET", "/challenges"}, {"POST", "/challenges"}, {"GET", "/challenges/" + id}, {"PUT", "/challenges/" + id}, {"PUT", "/challenges/" + id + "/active"},
		{"GET", "/holds"}, {"POST", "/holds/1/decision"},
		{"GET", "/users"}, {"GET", "/users/" + id}, {"POST", "/users/" + id + "/earning"}, {"POST", "/users/" + id + "/step-flags/1/reviews"},
		{"GET", "/analytics"}, {"GET", "/step-flags"}, {"POST", "/step-flags/1/reviews"},
	}
	for _, e := range endpoints {
		res := s.send(jsonRequest(e.method, api+e.path, "{}"), http.StatusUnauthorized)
		assert.JSONEq(t, `{"code":"invalid_session"}`, res.Body.String())
	}
	s.signInOperator()
	s.setRole("customer")
	for _, e := range endpoints {
		res := s.send(jsonRequest(e.method, api+e.path, "{}"), http.StatusForbidden)
		assert.JSONEq(t, `{"code":"forbidden"}`, res.Body.String(), "revoked access should apply at once")
		require.Len(t, res.Result().Cookies(), 1)
		assert.Negative(t, res.Result().Cookies()[0].MaxAge, "the cookie should be removed")
	}
}

func TestSignIn(t *testing.T) {
	s := newSite(t)
	assert.JSONEq(t, `{"google_client_id":"client-id"}`, s.get(api+"/login", http.StatusOK))

	for credential, location := range map[string]string{"bad": "/admin/login?notice=failed", "good": "/admin/login?notice=forbidden"} {
		res := s.googleSignIn(credential, "csrf")
		assert.Equal(t, location, res.Header().Get("Location"))
		assert.Empty(t, res.Result().Cookies(), "a refused sign-in should not get a session")
	}
	count, _ := s.sessions()
	assert.Zero(t, count, "a refused sign-in should leave no session")

	s.signInOperator()
	assert.Equal(t, cookieName, s.cookie.Name)
	assert.True(t, s.cookie.HttpOnly && s.cookie.Secure && s.cookie.SameSite == http.SameSiteStrictMode)
	assert.Equal(t, "/api/v1/admin", s.cookie.Path, "only the operator endpoints should receive the cookie")
	assert.Equal(t, 12*60*60, s.cookie.MaxAge)
	count, longest := s.sessions()
	assert.Equal(t, 1, count)
	assert.LessOrEqual(t, longest, service.OperatorSessionTTL)
	assert.JSONEq(t, `{"id":"`+s.operatorID()+`","email":"operator@example.com","role":"operator"}`, s.get(api+"/me", http.StatusOK))
	s.get(api+"/step-flags", http.StatusOK)

	res := s.send(jsonRequest(http.MethodPost, api+"/logout", ""), http.StatusNoContent)
	assert.Negative(t, res.Result().Cookies()[0].MaxAge)
	res = s.send(httptest.NewRequest(http.MethodGet, api+"/campaigns", nil), http.StatusUnauthorized)
	assert.Negative(t, res.Result().Cookies()[0].MaxAge, "a signed-out cookie should stop working")
}

func TestPasswordSignIn(t *testing.T) {
	s := newSite(t)
	email := "ops-" + s.subject + "@example.com"
	password := strings.Repeat("x", 20)
	signIn := func(password string, status int) *httptest.ResponseRecorder {
		body, err := json.Marshal(object{"email": email, "password": password})
		require.NoError(t, err)
		return s.send(jsonRequest(http.MethodPost, api+"/login", string(body)), status)
	}
	res := signIn(password, http.StatusUnauthorized)
	assert.JSONEq(t, `{"code":"invalid_credentials"}`, res.Body.String())
	assert.Empty(t, res.Result().Cookies())
	s.change(http.MethodPost, api+"/login", object{"email": email, "password": password, "role": "operator"}, http.StatusBadRequest)
}

func TestCrossSiteRequestsAreRefused(t *testing.T) {
	s := newSite(t)
	s.signInOperator()
	id := uuid.New().String()
	for _, e := range []struct{ method, path string }{
		{"POST", "/login"}, {"POST", "/logout"}, {"POST", "/partners"}, {"PUT", "/partners/" + id},
		{"POST", "/campaigns"}, {"PUT", "/campaigns/" + id}, {"PUT", "/campaigns/" + id + "/active"}, {"POST", "/campaigns/" + id + "/codes"},
		{"POST", "/users/" + id + "/earning"}, {"POST", "/users/" + id + "/step-flags/1/reviews"}, {"POST", "/step-flags/1/reviews"},
		{"POST", "/holds/1/decision"},
	} {
		for name, header := range map[string][2]string{
			"another site":      {"Sec-Fetch-Site", "cross-site"},
			"a sibling address": {"Sec-Fetch-Site", "same-site"},
			"an older browser":  {"Origin", "https://evil.example"},
		} {
			req := httptest.NewRequest(e.method, api+e.path, strings.NewReader("{}"))
			req.Header.Set(header[0], header[1])
			assert.JSONEq(t, `{"code":"cross_site_request"}`, s.send(req, http.StatusForbidden).Body.String(), name)
		}
	}
	for _, csrf := range []string{"other", ""} {
		res := s.googleSignIn("good", csrf)
		assert.Equal(t, "/admin/login?notice=failed", res.Header().Get("Location"))
		assert.Empty(t, res.Result().Cookies())
	}
	req := httptest.NewRequest(http.MethodPost, api+"/partners", strings.NewReader(`{"id":"x","name":""}`))
	req.Header.Set("Origin", "https://example.com") // this site
	s.send(req, http.StatusNotFound)
	s.get(api+"/me", http.StatusOK)
}

func TestApp(t *testing.T) {
	s := newSite(t)
	for _, path := range []string{
		"/admin", "/admin/", "/admin/campaigns", "/admin/campaigns?page=2", "/admin/campaigns/new", "/admin/campaigns/" + s.subject,
		"/admin/partners", "/admin/holds", "/admin/users?q=a", "/admin/users/" + s.subject, "/admin/analytics", "/admin/login",
	} {
		res := s.send(httptest.NewRequest(http.MethodGet, path, nil), http.StatusOK)
		assert.Contains(t, res.Body.String(), "<!doctype html>")
		header := res.Header()
		assert.Equal(t, "no-store", header.Get("Cache-Control"))
		assert.Equal(t, "nosniff", header.Get("X-Content-Type-Options"))
		policy := header.Get("Content-Security-Policy")
		for _, want := range []string{"default-src 'none'", "frame-ancestors 'none'", "script-src 'self'"} {
			assert.Contains(t, policy, want)
		}
		assert.NotRegexp(t, `script-src[^;]*unsafe`, policy)
		assert.Equal(t, path == "/admin/login", strings.Contains(policy, "accounts.google.com"), "only sign-in should allow Google")
	}
	for path, contentType := range map[string]string{
		"/admin/assets/index-abc.js": "text/javascript; charset=utf-8", "/admin/assets/index-abc.css": "text/css; charset=utf-8",
	} {
		header := s.send(httptest.NewRequest(http.MethodGet, path, nil), http.StatusOK).Header()
		assert.Equal(t, contentType, header.Get("Content-Type"))
		assert.Contains(t, header.Get("Cache-Control"), "immutable")
	}
	missing := s.send(httptest.NewRequest(http.MethodGet, "/admin/assets/old.js", nil), http.StatusNotFound)
	assert.Equal(t, "no-store", missing.Header().Get("Cache-Control"))
	assert.Equal(t, "no-store", s.send(httptest.NewRequest(http.MethodGet, api+"/me", nil), http.StatusUnauthorized).Header().Get("Cache-Control"))
}

func TestAppNotBuilt(t *testing.T) {
	s := newSite(t)
	s.handler.app = fstest.MapFS{}
	assert.Contains(t, s.get("/admin/campaigns", http.StatusServiceUnavailable), "chưa được dựng")
}

func TestManageInventory(t *testing.T) {
	ctx := t.Context()
	s := newSite(t)
	s.signInOperator()
	partnerID, id := uuid.New().String(), uuid.New().String()
	name := "Quán " + partnerID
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

	s.change(http.MethodPost, api+"/partners", object{"id": partnerID, "name": name}, http.StatusNoContent)
	s.change(http.MethodPost, api+"/partners", object{"id": partnerID, "name": name}, http.StatusNoContent) // sent again
	assert.JSONEq(t, `{"code":"partner_exists"}`,
		s.change(http.MethodPost, api+"/partners", object{"id": uuid.New().String(), "name": name}, http.StatusConflict))
	assert.JSONEq(t, `{"code":"invalid_fields","fields":["name"]}`,
		s.change(http.MethodPost, api+"/partners", object{"id": uuid.New().String(), "name": " "}, http.StatusBadRequest))
	name += " mới"
	s.change(http.MethodPut, api+"/partners/"+partnerID, object{"name": name}, http.StatusNoContent)
	assert.JSONEq(t, `{"code":"partner_not_found"}`,
		s.change(http.MethodPut, api+"/partners/"+uuid.New().String(), object{"name": name + "2"}, http.StatusNotFound))
	partners := read[struct{ Partners []partnerResponse }](s, api+"/partners").Partners
	assert.Contains(t, partners, partnerResponse{ID: partnerID, Name: name})

	form := object{
		"title": "Giảm 30.000đ", "description": "", "category": "tea", "points_price": 0, "terms": "Một đồ uống", "valid_days": 30,
		"image_url": nil, "starts_at": "2026-12-01T08:00:00+07:00", "ends_at": "2026-11-01T08:00:00+07:00",
		"unit_cost_vnd": -1, "limit_per_user": 0,
	}
	creation := func() object {
		result := object{"id": id, "partner_id": partnerID}
		maps.Copy(result, form)
		return result
	}
	assert.JSONEq(t, `{"code":"invalid_fields","fields":["category","points_price","ends_at","unit_cost_vnd","limit_per_user"]}`,
		s.change(http.MethodPost, api+"/campaigns", creation(), http.StatusBadRequest), "every field to fix should be listed at once")

	form["category"], form["points_price"], form["ends_at"], form["unit_cost_vnd"], form["limit_per_user"] = "coffee", 1000, nil, 20_000, 2
	path := api + "/campaigns/" + id
	missingStart := creation()
	delete(missingStart, "starts_at")
	assert.JSONEq(t, `{"code":"invalid_fields","fields":["starts_at"]}`, s.change(http.MethodPost, api+"/campaigns", missingStart, http.StatusBadRequest))
	unknownPartner := creation()
	unknownPartner["partner_id"] = uuid.New().String()
	assert.JSONEq(t, `{"code":"invalid_fields","fields":["partner_id"]}`, s.change(http.MethodPost, api+"/campaigns", unknownPartner, http.StatusBadRequest))
	s.change(http.MethodPost, api+"/campaigns", creation(), http.StatusNoContent)
	s.change(http.MethodPost, api+"/campaigns", creation(), http.StatusNoContent) // sent again

	campaign := read[campaignResponse](s, path)
	assert.Equal(t, time.Date(2026, 12, 1, 1, 0, 0, 0, time.UTC), *campaign.StartsAt)
	assert.Equal(t, statusOff, campaign.Status, "a new campaign should be hidden")
	assert.Equal(t, partnerID, campaign.PartnerID)
	assert.Equal(t, name, campaign.Partner)
	assert.EqualValues(t, 20_000, *campaign.UnitCostVND)
	assert.EqualValues(t, 2, *campaign.LimitPerUser)
	assert.Nil(t, campaign.EndsAt)

	upload := func(pasted, file string, status int) string {
		t.Helper()
		var body bytes.Buffer
		writer := multipart.NewWriter(&body)
		require.NoError(t, writer.WriteField("codes", pasted))
		if file != "" {
			part, err := writer.CreateFormFile("file", "codes.csv")
			require.NoError(t, err)
			_, err = part.Write([]byte(file))
			require.NoError(t, err)
		}
		require.NoError(t, writer.Close())
		req := httptest.NewRequest(http.MethodPost, path+"/codes", &body)
		req.Header.Set("Content-Type", writer.FormDataContentType())
		return s.send(req, status).Body.String()
	}
	assert.JSONEq(t, `{"code":"codes_and_file"}`, upload("SECRET-1", "SECRET-2", http.StatusBadRequest))
	assert.JSONEq(t, `{"code":"invalid_codes","lines":[2],"line_count":1}`, upload("", "SECRET-1\nSECRET-2,5", http.StatusBadRequest))
	assert.JSONEq(t, `{"code":"invalid_codes","lines":[2],"line_count":1}`, upload("", "SECRET-1\nSECRET-\xe9", http.StatusBadRequest), "text that is not UTF-8 should be refused")
	many := upload(strings.Repeat("a,b\n", 12), "", http.StatusBadRequest)
	assert.JSONEq(t, `{"code":"invalid_codes","lines":[1,2,3,4,5,6,7,8,9,10],"line_count":12}`, many)
	assert.JSONEq(t, `{"code":"no_codes"}`, upload("", "", http.StatusBadRequest))
	assert.JSONEq(t, `{"code":"invalid_request"}`, upload(strings.Repeat("x", maxImportSize), "", http.StatusBadRequest))
	assert.Zero(t, read[campaignResponse](s, path).CodesLeft, "a rejected import should add nothing")
	assert.JSONEq(t, `{"added":2,"duplicates":1,"elsewhere":0}`, upload("", "SECRET-1\r\nSECRET-2\r\nSECRET-1", http.StatusOK))
	assert.JSONEq(t, `{"added":1,"duplicates":2,"elsewhere":0}`, upload("SECRET-1\nSECRET-2\nSECRET-3", "", http.StatusOK))
	page := s.get(path, http.StatusOK)
	assert.NotContains(t, page+s.get(api+"/campaigns", http.StatusOK), "SECRET", "saved codes should never be shown")
	assert.Contains(t, page, `"codes_left":3,"codes_assigned":0`)

	_, err := s.vouchers.Get(ctx, uuid.New().String(), id)
	assert.ErrorIs(t, err, voucher.ErrNotFound)
	s.change(http.MethodPut, path+"/active", object{}, http.StatusBadRequest)
	s.change(http.MethodPut, path+"/active", object{"active": true}, http.StatusNoContent)
	visible, err := s.vouchers.Get(ctx, uuid.New().String(), id)
	require.NoError(t, err)
	assert.True(t, visible.Available)
	form["points_price"], form["unit_cost_vnd"], form["limit_per_user"] = 1500, nil, nil
	s.change(http.MethodPut, path, form, http.StatusNoContent)
	list := read[struct {
		Campaigns []campaignResponse
	}](s, api+"/campaigns").Campaigns
	index := slices.IndexFunc(list, func(c campaignResponse) bool { return c.ID == id })
	require.GreaterOrEqual(t, index, 0)
	assert.EqualValues(t, 1500, list[index].PointsPrice)
	assert.Nil(t, list[index].UnitCostVND, "an empty cost should clear it")
	assert.Nil(t, list[index].LimitPerUser, "an empty limit should clear it")
	s.change(http.MethodPut, path+"/active", object{"active": false}, http.StatusNoContent)
	_, err = s.vouchers.Get(ctx, uuid.New().String(), id)
	assert.ErrorIs(t, err, voucher.ErrNotFound)

	for _, missing := range []string{uuid.New().String(), "x"} {
		assert.JSONEq(t, `{"code":"campaign_not_found"}`, s.get(api+"/campaigns/"+missing, http.StatusNotFound))
		s.change(http.MethodPut, api+"/campaigns/"+missing, form, http.StatusNotFound)
	}
	for _, page := range []string{"0", "x", "10001"} {
		s.get(api+"/campaigns?page="+page, http.StatusBadRequest)
	}
}

func TestStatusOf(t *testing.T) {
	now := time.Now()
	past, future := now.Add(-time.Hour), now.Add(time.Hour)
	campaign := func(active bool, starts time.Time, ends *time.Time, codes int) voucher.Campaign {
		return voucher.Campaign{Active: active, CodesLeft: codes, CampaignDetails: voucher.CampaignDetails{StartsAt: starts, EndsAt: ends}}
	}
	assert.Equal(t, statusOff, statusOf(campaign(false, past, nil, 1), now))
	assert.Equal(t, statusEnded, statusOf(campaign(true, past, &past, 1), now))
	assert.Equal(t, statusScheduled, statusOf(campaign(true, future, nil, 1), now))
	assert.Equal(t, statusNoCodes, statusOf(campaign(true, past, &future, 0), now))
	assert.Equal(t, statusLive, statusOf(campaign(true, past, &future, 1), now))
}
