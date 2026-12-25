package admin

import (
	"context"
	"net/http"
	"net/http/httptest"
	"net/url"
	"strconv"
	"strings"
	"testing"
	"time"
	"uuid"

	"github.com/Andyvo1009/w2e/backend/internal/earning"
	"github.com/Andyvo1009/w2e/backend/internal/recording"
	"github.com/Andyvo1009/w2e/backend/internal/wallet"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

// walker is a customer with a credited award, a held award, two flags and a redeemed voucher.
type walker struct {
	id, email, code string
	flag            int64
}

func (s *site) createWalker(name string) walker {
	t := s.t
	t.Helper()
	ctx := t.Context()
	unique := uuid.New().String()
	w := walker{email: name + "-" + unique + "@example.com", code: "CODE-" + unique}

	var partnerID, campaignID, codeID string
	require.NoError(t, s.pool.QueryRow(ctx, "INSERT INTO partners (name) VALUES ('Review partner') RETURNING id::text").Scan(&partnerID))
	require.NoError(t, s.pool.QueryRow(ctx, `
		INSERT INTO voucher_campaigns (partner_id, title, category, points_price, terms, valid_days, active)
		VALUES ($1, 'Review voucher', 'coffee', 10, 'Terms', 30, TRUE) RETURNING id::text
	`, partnerID).Scan(&campaignID))
	require.NoError(t, s.pool.QueryRow(ctx, "INSERT INTO voucher_codes (campaign_id, code, assigned_at) VALUES ($1, $2, NOW()) RETURNING id::text", campaignID, w.code).Scan(&codeID))
	t.Cleanup(func() {
		for _, query := range []string{
			"DELETE FROM voucher_codes WHERE campaign_id = $1",
			"DELETE FROM voucher_campaigns WHERE id = $1",
		} {
			_, err := s.pool.Exec(context.Background(), query, campaignID)
			assert.NoError(t, err)
		}
		_, err := s.pool.Exec(context.Background(), "DELETE FROM partners WHERE id = $1", partnerID)
		assert.NoError(t, err)
	})

	require.NoError(t, s.pool.QueryRow(ctx, `
		INSERT INTO users (id, email, full_name) VALUES (gen_random_uuid(), $1, '<script>alert(1)</script>') RETURNING id::text
	`, w.email).Scan(&w.id))
	t.Cleanup(func() {
		_, err := s.pool.Exec(context.Background(), "DELETE FROM users WHERE id = $1", w.id)
		assert.NoError(t, err)
	})
	walletService := wallet.NewService(wallet.NewPostgresRepo(s.pool))
	_, err := earning.NewService(earning.NewPostgresRepo(s.pool), walletService).AwardDays(ctx, w.id,
		[]earning.DayTotal{{Day: time.Date(2026, 12, 20, 0, 0, 0, 0, time.UTC), Steps: 5_000}})
	require.NoError(t, err)
	_, err = s.pool.Exec(ctx, `
		INSERT INTO voucher_redemptions (user_id, code_id, idempotency_key, points_price, expires_at)
		VALUES ($1, $2, gen_random_uuid(), 10, NOW() + INTERVAL '30 days')
	`, w.id, codeID)
	require.NoError(t, err)
	_, err = walletService.Post(ctx, w.id, wallet.Entry{Kind: wallet.KindDebit, Amount: -10, Reason: wallet.ReasonRedemption, Reference: codeID, IdempotencyKey: "redeem"})
	require.NoError(t, err)
	require.NoError(t, s.pool.QueryRow(ctx, `
		INSERT INTO step_flags (user_id, day, rule, steps) VALUES ($1, '2026-12-20', 'step_jump', 5000) RETURNING id
	`, w.id).Scan(&w.flag))
	return w
}

func (s *site) operatorID() string {
	s.t.Helper()
	var id string
	require.NoError(s.t, s.pool.QueryRow(s.t.Context(), "SELECT user_id::text FROM auth_identities WHERE provider_user_id = $1", s.subject).Scan(&id))
	return id
}

func TestUserPagesNeedAnOperator(t *testing.T) {
	s := newSite(t)
	const id = "00000000-0000-4000-8000-000000000011"
	for _, req := range []*http.Request{
		httptest.NewRequest(http.MethodGet, "/admin/users", nil),
		httptest.NewRequest(http.MethodGet, "/admin/users/"+id, nil),
		formRequest("/admin/users/"+id+"/earning", url.Values{"suspended": {"true"}, "note": {"x"}}),
		formRequest("/admin/users/"+id+"/flags/1", url.Values{"decision": {"cleared"}}),
	} {
		res := s.send(req, http.StatusSeeOther)
		assert.Equal(t, "/admin/login", res.Header().Get("Location"))
	}
}

func TestReviewUser(t *testing.T) {
	s := newSite(t)
	s.signInOperator()
	w := s.createWalker("walker")
	other := s.createWalker("other")
	page := "/admin/users/" + w.id

	list := s.get("/admin/users?q="+url.QueryEscape(strings.ToUpper(w.email)), http.StatusOK)
	assert.Contains(t, list, w.email, "search should ignore case")
	assert.Contains(t, list, `href="/admin/users/`+w.id+`"`)
	assert.Contains(t, s.get("/admin/users?q="+w.id, http.StatusOK), w.email, "search should find an ID")
	assert.NotContains(t, s.get("/admin/users?q=%25", http.StatusOK), "Có lỗi", "a wildcard should be searched as text")
	assert.NotContains(t, list, other.email)
	assert.Contains(t, s.get("/admin/users?q=nobody-"+s.subject, http.StatusOK), "Không tìm thấy")

	body := s.get(page, http.StatusOK)
	for _, want := range []string{w.email, "Đang tích điểm", "Số bước tăng đột ngột", "Điểm từ bước chân", "&#43;50", "−10", w.code, "Review voucher"} {
		assert.Contains(t, body, want)
	}
	assert.NotContains(t, body, "<script>alert", "names should be escaped")
	assert.NotContains(t, body, other.code, "the page should only show this user's vouchers")

	rejected := s.post(page+"/earning", url.Values{"suspended": {"true"}, "note": {"  "}}, http.StatusBadRequest).Body.String()
	assert.Contains(t, rejected, "Nhập lý do")
	res := s.post(page+"/earning", url.Values{"suspended": {"true"}, "note": {"Step jumps on many days"}}, http.StatusSeeOther)
	assert.Equal(t, page+"?notice=earning-suspended", res.Header().Get("Location"))
	body = s.get(page+"?notice=earning-suspended", http.StatusOK)
	assert.Contains(t, body, "Đang tạm dừng tích điểm")
	assert.Contains(t, body, "Step jumps on many days")
	assert.Contains(t, body, s.operatorID(), "the trail should name the operator")

	walletService := wallet.NewService(wallet.NewPostgresRepo(s.pool))
	earningService := earning.NewService(earning.NewPostgresRepo(s.pool), walletService)
	_, err := earningService.AwardDays(t.Context(), w.id, []earning.DayTotal{{Day: time.Date(2026, 12, 21, 0, 0, 0, 0, time.UTC), Steps: 3_000}})
	require.NoError(t, err)
	assert.Contains(t, s.get(page, http.StatusOK), "30 điểm sẽ được cộng", "the page should show what restoring will credit")
	s.post(page+"/earning", url.Values{"suspended": {"false"}, "note": {"Reviewed, genuine"}}, http.StatusSeeOther)
	balance, err := walletService.Balance(t.Context(), w.id)
	require.NoError(t, err)
	assert.EqualValues(t, 70, balance, "restoring should credit the held points")

	flagPath := page + "/flags/" + strconv.FormatInt(w.flag, 10)
	s.post(flagPath, url.Values{"decision": {"maybe"}}, http.StatusBadRequest)
	s.post("/admin/users/"+other.id+"/flags/"+strconv.FormatInt(w.flag, 10), url.Values{"decision": {"cleared"}}, http.StatusNotFound)
	res = s.post(flagPath, url.Values{"decision": {"cleared"}, "note": {"Charity walk"}}, http.StatusSeeOther)
	assert.Equal(t, page+"?notice=flag-reviewed#flags", res.Header().Get("Location"))
	body = s.get(page, http.StatusOK)
	assert.Contains(t, body, "Hợp lệ ·")
	assert.Contains(t, body, "Charity walk")

	s.get("/admin/users/00000000-0000-4000-8000-000000000099", http.StatusNotFound)
	s.get("/admin/users/not-an-id", http.StatusNotFound)
	s.post("/admin/users/00000000-0000-4000-8000-000000000099/earning", url.Values{"suspended": {"true"}, "note": {"x"}}, http.StatusNotFound)
}

func TestUserPageShowsGPSEvidence(t *testing.T) {
	s := newSite(t)
	s.signInOperator()
	ctx := t.Context()
	w := s.createWalker("gps")

	// A "walk" at 10 m/s for two minutes: a ride.
	started := time.Now().Add(-2 * time.Hour).UTC().Truncate(time.Second)
	points := make([]recording.Point, 41)
	for i := range points {
		points[i] = recording.Point{RecordedAt: started.Add(time.Duration(i) * 3 * time.Second),
			Latitude: 10.7769 + float64(i)*30/111_195, Longitude: 106.7009, AccuracyMeters: 8, Segment: 1}
	}
	consentVersion := 1
	_, err := s.recordings.UpdateConsent(ctx, w.id, true, &consentVersion)
	require.NoError(t, err)
	_, err = s.recordings.Save(ctx, w.id, recording.Upload{ID: uuid.New().String(), Kind: recording.KindWalk,
		StartedAt: started, EndedAt: started.Add(3 * time.Minute), Points: points})
	require.NoError(t, err)
	require.NoError(t, s.recordings.Review(ctx))

	page := s.get("/admin/users/"+w.id, http.StatusOK)
	assert.Contains(t, page, "Dấu hiệu GPS")
	assert.Contains(t, page, "Quá nhanh")
	assert.Contains(t, page, "35,6 km/h", "about 10 m/s")
	assert.Contains(t, page, "GPS: nhanh hơn đi bộ, chạy bộ", "the review raised a flag")
	assert.Contains(t, page, "10,8 km/h", "the walking limit is shown")
}

func TestUserPageWithoutRecordings(t *testing.T) {
	s := newSite(t)
	s.signInOperator()
	w := s.createWalker("no-gps")
	assert.Contains(t, s.get("/admin/users/"+w.id, http.StatusOK), "Người dùng chưa ghi buổi nào.")
}
