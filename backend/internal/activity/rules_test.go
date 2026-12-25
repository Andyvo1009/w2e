package activity

import (
	"encoding/json"
	"fmt"
	"net/http"
	"sync"
	"testing"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestBrokenRules(t *testing.T) {
	vietnam := testService(t, nil, consentStub{}).location
	at := func(hour, minute int) time.Time { return time.Date(2026, 12, 21, hour, minute, 0, 0, vietnam) }
	report := func(steps int32, observed time.Time) Report {
		return Report{Day: date(21), Steps: steps, ObservedAt: observed}
	}
	previous := func(steps int32, observed time.Time) *Report {
		r := report(steps, observed)
		return &r
	}
	manualPrevious := func(steps, manual int32, observed time.Time) *Report {
		r := withManual(report(steps, observed), manual)
		return &r
	}
	tests := []struct {
		name     string
		report   Report
		previous *Report
		want     []Rule
	}{
		{"ordinary day", report(8_000, at(20, 0)), previous(6_000, at(18, 0)), nil},
		{"50,000 steps", report(50_000, at(23, 0)), nil, nil},
		{"over 50,000 steps", report(50_001, at(23, 0)), nil, []Rule{RuleHighVolume}},
		{"100,000 steps", report(100_000, at(23, 0)), nil, []Rule{RuleHighVolume}},
		{"over 100,000 steps", report(100_001, at(23, 0)), previous(0, at(22, 59)), []Rule{RuleImpossibleVolume}},
		{"250 a minute since midnight", report(16_250, at(1, 0)), nil, nil},
		{"faster since midnight", report(16_251, at(1, 0)), nil, []Rule{RuleHighRate}},
		{"walking across midnight", report(150, at(0, 0)), nil, nil},
		{"past day read the next morning", Report{Day: date(21), Steps: 45_000, ObservedAt: at(31, 0)}, nil, nil},
		{"200 a minute between syncs", report(8_000, at(12, 10)), previous(5_000, at(12, 0)), nil},
		{"faster between syncs", report(8_001, at(12, 10)), previous(5_000, at(12, 0)), []Rule{RuleStepJump}},
		{"small batch seconds apart", report(5_400, at(12, 0).Add(5*time.Second)), previous(5_000, at(12, 0)), nil},
		{"corrected lower total", report(1_000, at(12, 1)), previous(9_000, at(12, 0)), nil},
		{"late older reading", report(9_000, at(12, 0)), previous(1_000, at(12, 1)), nil},
		{"typed-in steps over every limit", withManual(report(150_000, at(1, 0)), 149_000), previous(0, at(0, 59)), nil},
		{"eligible steps over the limit", withManual(report(150_000, at(23, 0)), 49_999), nil, []Rule{RuleImpossibleVolume}},
		{"typed-in steps deleted", report(5_000, at(12, 1)), manualPrevious(9_000, 4_000, at(12, 0)), nil},
		{"typed-in steps no longer marked", report(9_000, at(12, 1)), manualPrevious(9_000, 6_000, at(12, 0)), []Rule{RuleStepJump}},
		{"several rules", report(60_000, at(2, 0)), previous(0, at(1, 0)), []Rule{RuleHighVolume, RuleHighRate, RuleStepJump}},
	}
	for _, test := range tests {
		t.Run(test.name, func(t *testing.T) {
			assert.Equal(t, test.want, brokenRules(test.report, test.previous, vietnam))
		})
	}
}

func TestSyncFlagsAndRejects(t *testing.T) {
	ctx := t.Context()
	pool := testPool(t)
	userID := createUser(t, pool)
	repo := NewPostgresRepo(pool)
	service := testService(t, repo, consentStub{allowed: true})
	service.now = func() time.Time { return fixedNow.Add(20 * time.Hour) }
	flags := func() map[string]int32 {
		t.Helper()
		rows, err := pool.Query(ctx, "SELECT day::text || ' ' || rule, steps FROM step_flags WHERE user_id = $1", userID)
		require.NoError(t, err)
		defer rows.Close()
		found := map[string]int32{}
		for rows.Next() {
			var key string
			var steps int32
			require.NoError(t, rows.Scan(&key, &steps))
			found[key] = steps
		}
		require.NoError(t, rows.Err())
		return found
	}
	sync := func(reports ...Report) SyncResult {
		t.Helper()
		result, err := service.Sync(ctx, userID, "healthkit", phone, reports)
		require.NoError(t, err)
		return result
	}

	result := sync(Report{Day: date(20), Steps: 7_000, ObservedAt: fixedNow}, Report{Day: date(21), Steps: 2_000, ObservedAt: fixedNow.Add(time.Hour)})
	require.Len(t, result.Days, 2)
	assert.Empty(t, result.Rejected)
	assert.Empty(t, flags())

	// The impossible day is dropped, and the other day still syncs and earns.
	result = sync(Report{Day: date(19), Steps: 100_001, ObservedAt: fixedNow}, Report{Day: date(21), Steps: 60_000, ObservedAt: fixedNow.Add(2 * time.Hour)})
	assert.Equal(t, []Rejection{{date(19), ReasonImpossibleVolume}}, result.Rejected)
	require.Len(t, result.Days, 1)
	assert.True(t, result.Days[0].Day.Equal(date(21)))
	assert.EqualValues(t, 60_000, result.Days[0].Steps)
	require.NotNil(t, result.Days[0].Points, "a flagged day should keep its points")
	want := map[string]int32{
		"2026-12-19 impossible_volume": 100_001,
		"2026-12-21 high_volume":       60_000,
		"2026-12-21 high_rate":         60_000,
		"2026-12-21 step_jump":         60_000,
	}
	assert.Equal(t, want, flags())
	total, err := repo.DailySteps(ctx, userID, date(19))
	require.NoError(t, err)
	assert.Nil(t, total, "a rejected total should not be stored")

	// A rejected total also leaves the stored one alone, and repeats add no flags.
	result = sync(Report{Day: date(20), Steps: 200_000, ObservedAt: fixedNow.Add(time.Hour)})
	assert.Equal(t, []Rejection{{date(20), ReasonImpossibleVolume}}, result.Rejected)
	require.Len(t, result.Days, 1, "a rejected day should still report its accepted total")
	assert.EqualValues(t, 7_000, result.Days[0].Steps)
	total, err = repo.DailySteps(ctx, userID, date(20))
	require.NoError(t, err)
	assert.EqualValues(t, 7_000, total.Steps)
	want["2026-12-20 impossible_volume"] = 200_000
	sync(Report{Day: date(21), Steps: 61_000, ObservedAt: fixedNow.Add(3 * time.Hour)})
	assert.Equal(t, want, flags(), "a rule should be flagged once a day")
}

func TestFlagReviews(t *testing.T) {
	ctx := t.Context()
	pool := testPool(t)
	walker, operator := createUser(t, pool), createUser(t, pool)
	repo := NewPostgresRepo(pool)
	router := chi.NewRouter()
	NewHandler(testService(t, repo, consentStub{})).RegisterAdmin(router)

	flagIDs := make([]int64, 3)
	for i := range flagIDs {
		require.NoError(t, pool.QueryRow(ctx, "INSERT INTO step_flags (user_id, day, rule, steps) VALUES ($1, $2, 'high_volume', 60000) RETURNING id",
			walker, date(10+i)).Scan(&flagIDs[i]))
	}

	review := Review{OperatorID: operator, Decision: DecisionConfirmed, Note: "same total every day"}
	first, err := repo.SaveReview(ctx, flagIDs[1], "", review)
	require.NoError(t, err)
	var wg sync.WaitGroup
	for range 10 {
		wg.Go(func() {
			again, err := repo.SaveReview(ctx, flagIDs[1], "", review)
			assert.NoError(t, err)
			assert.True(t, again.CreatedAt.Equal(first.CreatedAt), "a retry should return the first review")
		})
	}
	wg.Wait()
	_, err = repo.SaveReview(ctx, flagIDs[1], "", Review{OperatorID: operator, Decision: DecisionCleared, Note: "charity walk"})
	require.NoError(t, err)
	count := func() (n int) {
		require.NoError(t, pool.QueryRow(ctx, "SELECT COUNT(*) FROM step_flag_reviews WHERE flag_id = ANY($1)", flagIDs).Scan(&n))
		return n
	}
	assert.Equal(t, 2, count(), "a changed decision should keep the earlier one")
	_, err = repo.SaveReview(ctx, 1<<62, "", review)
	assert.ErrorIs(t, err, ErrFlagNotFound)

	type page struct {
		Flags []struct {
			ID, Date, Rule string
			UserID         string `json:"user_id"`
			Rejected       bool
			Review         *struct{ Decision, Note string }
		}
		NextCursor *string `json:"next_cursor"`
	}
	list := func(query string) page {
		t.Helper()
		res := sendRequest(router, http.MethodGet, "/step-flags"+query, "")
		require.Equal(t, http.StatusOK, res.Code, res.Body)
		var got page
		require.NoError(t, json.Unmarshal(res.Body.Bytes(), &got))
		return got
	}
	// Other packages' tests can add flags to the same database, even between these, so
	// start at the newest of ours and read on to the next one that belongs to the walker.
	next := func(query, cursor string) page {
		t.Helper()
		for {
			got := list(query + "&limit=1&cursor=" + cursor)
			require.Len(t, got.Flags, 1)
			if got.Flags[0].UserID == walker {
				return got
			}
			require.NotNil(t, got.NextCursor)
			cursor = *got.NextCursor
		}
	}
	start := fmt.Sprint(flagIDs[2] + 1)
	open := next("?status=open", start)
	assert.Equal(t, fmt.Sprint(flagIDs[2]), open.Flags[0].ID)
	assert.Equal(t, "2026-12-12", open.Flags[0].Date)
	assert.Nil(t, open.Flags[0].Review)
	require.NotNil(t, open.NextCursor)
	assert.Equal(t, fmt.Sprint(flagIDs[0]), next("?status=open", *open.NextCursor).Flags[0].ID, "reviewed flags should leave the open list")
	reviewed := next("?status=reviewed", start)
	require.NotNil(t, reviewed.Flags[0].Review)
	assert.Equal(t, "cleared", reviewed.Flags[0].Review.Decision, "the latest review should apply")

	for _, bad := range []struct {
		method, path, body string
		status             int
	}{
		{http.MethodGet, "/step-flags?status=all", "", http.StatusBadRequest},
		{http.MethodGet, "/step-flags?limit=51", "", http.StatusBadRequest},
		{http.MethodGet, "/step-flags?cursor=x", "", http.StatusBadRequest},
		{http.MethodPost, "/step-flags/x/reviews", `{"decision":"cleared"}`, http.StatusNotFound},
		{http.MethodPost, fmt.Sprintf("/step-flags/%d/reviews", flagIDs[0]), `{"decision":"maybe"}`, http.StatusBadRequest},
	} {
		assert.Equal(t, bad.status, sendRequest(router, bad.method, bad.path, bad.body).Code, bad.path)
	}

	for _, query := range []string{
		"UPDATE step_flag_reviews SET note = 'x' WHERE flag_id = $1",
		"DELETE FROM step_flag_reviews WHERE flag_id = $1",
	} {
		_, err := pool.Exec(ctx, query, flagIDs[1])
		assert.ErrorContains(t, err, "append-only")
	}
	_, err = pool.Exec(ctx, "DELETE FROM users WHERE id = $1", operator)
	require.NoError(t, err)
	assert.Equal(t, 2, count(), "reviews should outlive the operator's account")
	_, err = pool.Exec(ctx, "DELETE FROM users WHERE id = $1", walker)
	require.NoError(t, err)
	assert.Zero(t, count(), "deleting the walker should remove their flags and reviews")
}

func TestSyncIsRateLimited(t *testing.T) {
	router := testRouter(testService(t, nil, consentStub{}))
	for range 30 {
		require.Equal(t, http.StatusBadRequest, sendRequest(router, http.MethodPost, "/health/sync", "{}").Code)
	}
	assert.Equal(t, http.StatusTooManyRequests, sendRequest(router, http.MethodPost, "/health/sync", "{}").Code)
}
