package admin

import (
	"context"
	"net/http"
	"net/url"
	"slices"
	"strconv"
	"strings"
	"testing"
	"time"
	"uuid"

	"github.com/Andyvo1009/w2e/backend/internal/activity"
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
		INSERT INTO users (id, email, full_name) VALUES (gen_random_uuid(), $1, 'Người Đi Bộ') RETURNING id::text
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

func TestReviewUser(t *testing.T) {
	s := newSite(t)
	s.signInOperator()
	w := s.createWalker("walker")
	other := s.createWalker("other")
	path := api + "/users/" + w.id

	search := func(query string) []string {
		t.Helper()
		var ids []string
		for _, account := range read[struct{ Users []accountResponse }](s, api+"/users?q="+url.QueryEscape(query)).Users {
			ids = append(ids, account.ID)
		}
		return ids
	}
	assert.Equal(t, []string{w.id}, search(strings.ToUpper(w.email)), "search should ignore case")
	assert.Equal(t, []string{w.id}, search(w.id), "search should find an ID")
	assert.NotContains(t, search("%"), w.id, "a wildcard should be searched as text")
	assert.Empty(t, search("nobody-"+s.subject))
	assert.Contains(t, search(""), w.id, "an empty search should list the newest")
	assert.Contains(t, s.get(api+"/users?q=nobody-"+s.subject, http.StatusOK), `"users":[]`)
	s.get(api+"/users?q="+strings.Repeat("a", 201), http.StatusBadRequest)

	user := read[userResponse](s, path)
	assert.Equal(t, w.email, user.Email)
	assert.EqualValues(t, 40, user.Balance)
	assert.False(t, user.Earning.Suspended)
	require.Len(t, user.Flags, 1)
	assert.Equal(t, activity.RuleStepJump, user.Flags[0].Rule)
	assert.Nil(t, user.Flags[0].Review)
	require.Len(t, user.Transactions, 2)
	assert.EqualValues(t, -10, user.Transactions[0].Amount)
	assert.EqualValues(t, 50, user.Transactions[1].Amount)
	assert.Equal(t, wallet.ReasonDailyAward, user.Transactions[1].Reason)
	require.Len(t, user.Redemptions, 1, "the page should only show this user's vouchers")
	assert.Equal(t, w.code, user.Redemptions[0].Code)
	assert.Equal(t, "Review voucher", user.Redemptions[0].Title)

	assert.JSONEq(t, `{"code":"invalid_note"}`, s.change(http.MethodPost, path+"/earning", object{"suspended": true, "note": "  "}, http.StatusBadRequest))
	s.change(http.MethodPost, path+"/earning", object{"note": "No state"}, http.StatusBadRequest)
	s.change(http.MethodPost, path+"/earning", object{"suspended": true, "note": "Step jumps on many days"}, http.StatusNoContent)
	user = read[userResponse](s, path)
	assert.True(t, user.Earning.Suspended)
	require.Len(t, user.Earning.Changes, 1)
	assert.Equal(t, "Step jumps on many days", user.Earning.Changes[0].Note)
	assert.Equal(t, s.operatorID(), user.Earning.Changes[0].OperatorID, "the trail should name the operator")

	walletService := wallet.NewService(wallet.NewPostgresRepo(s.pool))
	earningService := earning.NewService(earning.NewPostgresRepo(s.pool), walletService)
	_, err := earningService.AwardDays(t.Context(), w.id, []earning.DayTotal{{Day: time.Date(2026, 12, 21, 0, 0, 0, 0, time.UTC), Steps: 3_000}})
	require.NoError(t, err)
	assert.EqualValues(t, 30, read[userResponse](s, path).Earning.HeldPoints, "the page should show what restoring will credit")
	s.change(http.MethodPost, path+"/earning", object{"suspended": false, "note": "Reviewed, genuine"}, http.StatusNoContent)
	user = read[userResponse](s, path)
	assert.EqualValues(t, 70, user.Balance, "restoring should credit the held points")
	assert.Len(t, user.Earning.Changes, 2, "the trail should keep every change")

	review := "/step-flags/" + strconv.FormatInt(w.flag, 10) + "/reviews"
	assert.JSONEq(t, `{"code":"invalid_review"}`, s.change(http.MethodPost, path+review, object{"decision": "maybe"}, http.StatusBadRequest))
	assert.JSONEq(t, `{"code":"flag_not_found"}`,
		s.change(http.MethodPost, api+"/users/"+other.id+review, object{"decision": "cleared"}, http.StatusNotFound), "a flag belongs to one user")
	s.change(http.MethodPost, path+"/step-flags/x/reviews", object{"decision": "cleared"}, http.StatusNotFound)
	s.change(http.MethodPost, path+review, object{"decision": "cleared", "note": " Charity walk "}, http.StatusNoContent)
	user = read[userResponse](s, path)
	require.NotNil(t, user.Flags[0].Review)
	assert.Equal(t, activity.DecisionCleared, user.Flags[0].Review.Decision)
	assert.Equal(t, "Charity walk", user.Flags[0].Review.Note)
	assert.EqualValues(t, 70, user.Balance, "a review should not change points")

	const unknown = "/users/00000000-0000-4000-8000-000000000099"
	assert.JSONEq(t, `{"code":"user_not_found"}`, s.get(api+unknown, http.StatusNotFound))
	s.get(api+"/users/not-an-id", http.StatusNotFound)
	s.change(http.MethodPost, api+unknown+"/earning", object{"suspended": true, "note": "x"}, http.StatusNotFound)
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

	body := s.get(api+"/users/"+w.id, http.StatusOK)
	assert.NotContains(t, body, "106.7", "the route should stay out of the page")
	user := read[userResponse](s, api+"/users/"+w.id)
	require.NotNil(t, user.GPS)
	assert.InDelta(t, 3, user.GPS.Limits.WalkSpeedMPS, 0.001)
	require.Len(t, user.GPS.Recordings, 1)
	require.NotNil(t, user.GPS.Recordings[0].SpeedMPS)
	assert.InDelta(t, 9.9, *user.GPS.Recordings[0].SpeedMPS, 0.2)
	assert.True(t, user.GPS.Recordings[0].TooFast)
	require.Len(t, user.GPS.Days, 1)
	assert.Nil(t, user.GPS.Days[0].Steps, "the phone synced no steps that day")
	assert.True(t, slices.ContainsFunc(user.Flags, func(f activity.FlagResponse) bool {
		return f.Rule == activity.RuleGPSSpeed && f.Measured != nil
	}), "the review raised a flag")
}

func TestUserPageWithoutRecordings(t *testing.T) {
	s := newSite(t)
	s.signInOperator()
	w := s.createWalker("no-gps")
	assert.Contains(t, s.get(api+"/users/"+w.id, http.StatusOK), `"recordings":[],"more_recordings":false,"days":[]`)
}
