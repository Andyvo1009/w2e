package admin

import (
	"net/http"
	"strconv"
	"testing"
	"time"

	"github.com/Andyvo1009/w2e/backend/internal/activity"
	"github.com/Andyvo1009/w2e/backend/internal/earning"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

type holdPage struct {
	Holds      []holdResponse `json:"holds"`
	NextCursor *string        `json:"next_cursor"`
}

// findHold reads every page until it finds the user's hold.
func (s *site) findHold(status, userID string) *holdResponse {
	s.t.Helper()
	path := api + "/holds?status=" + status
	for cursor := ""; ; {
		page := read[holdPage](s, path+cursor)
		for _, hold := range page.Holds {
			if hold.UserID == userID {
				return &hold
			}
		}
		if page.NextCursor == nil {
			return nil
		}
		cursor = "&cursor=" + *page.NextCursor
	}
}

func TestReviewHolds(t *testing.T) {
	s := newSite(t)
	s.signInOperator()
	w := s.createWalker("held")
	day := time.Date(2026, 12, 21, 0, 0, 0, 0, time.UTC)
	_, err := s.pool.Exec(t.Context(), "INSERT INTO step_flags (user_id, day, rule, steps) VALUES ($1, $2, 'high_volume', 60000)", w.id, day)
	require.NoError(t, err)
	_, err = s.handler.earning.AwardDays(t.Context(), w.id, []earning.DayTotal{{Day: day, Steps: 60_000}})
	require.NoError(t, err)

	hold := s.findHold("open", w.id)
	require.NotNil(t, hold)
	assert.Equal(t, w.email, hold.Email)
	assert.Equal(t, "2026-12-21", hold.Date)
	assert.EqualValues(t, 100, hold.Points)
	require.Len(t, hold.Flags, 1, "only the day's own flags are its reasons")
	assert.Equal(t, activity.RuleHighVolume, hold.Flags[0].Rule)
	assert.Equal(t, 7*24*time.Hour, hold.ReleaseAt.Sub(hold.CreatedAt).Round(time.Second))
	assert.Nil(t, hold.Decision)
	user := read[userResponse](s, api+"/users/"+w.id)
	assert.EqualValues(t, 100, user.Earning.UnderReviewPoints)
	assert.Zero(t, user.Earning.HeldPoints)
	assert.EqualValues(t, 40, user.Balance)

	path := api + "/holds/" + hold.ID + "/decision"
	assert.JSONEq(t, `{"code":"invalid_note"}`, s.change(http.MethodPost, path, object{"decision": "approved", "note": " "}, http.StatusBadRequest))
	assert.JSONEq(t, `{"code":"invalid_request"}`, s.change(http.MethodPost, path, object{"decision": "maybe", "note": "x"}, http.StatusBadRequest))
	s.change(http.MethodPost, path, object{"decision": "approved", "note": "Charity walk"}, http.StatusNoContent)
	s.change(http.MethodPost, path, object{"decision": "approved", "note": "Charity walk"}, http.StatusNoContent) // sent again
	assert.JSONEq(t, `{"code":"hold_decided"}`, s.change(http.MethodPost, path, object{"decision": "rejected", "note": "Fake"}, http.StatusConflict))
	assert.EqualValues(t, 140, read[userResponse](s, api+"/users/"+w.id).Balance)

	assert.Nil(t, s.findHold("open", w.id))
	hold = s.findHold("decided", w.id)
	require.NotNil(t, hold)
	require.NotNil(t, hold.Decision)
	assert.Equal(t, earning.DecisionApproved, hold.Decision.Decision)
	assert.Equal(t, "Charity walk", hold.Decision.Note)
	require.NotNil(t, hold.Decision.OperatorID)
	assert.Equal(t, s.operatorID(), *hold.Decision.OperatorID)
	assert.EqualValues(t, 100, hold.Points, "the record should keep the points that were on hold")

	for _, id := range []string{"x", strconv.FormatInt(1<<62, 10)} {
		assert.JSONEq(t, `{"code":"hold_not_found"}`,
			s.change(http.MethodPost, api+"/holds/"+id+"/decision", object{"decision": "approved", "note": "x"}, http.StatusNotFound))
	}
	for _, query := range []string{"status=x", "cursor=0", "cursor=x"} {
		s.get(api+"/holds?"+query, http.StatusBadRequest)
	}
}

func TestHoldsPageThrough(t *testing.T) {
	s := newSite(t)
	s.signInOperator()
	w := s.createWalker("many")
	for i := range holdsPerPage + 1 {
		_, err := s.pool.Exec(t.Context(), `
			INSERT INTO award_holds (user_id, day, release_at) VALUES ($1, DATE '2026-10-01' + $2::integer, NOW() + INTERVAL '7 days')
		`, w.id, i)
		require.NoError(t, err)
	}
	page := read[holdPage](s, api+"/holds")
	require.Len(t, page.Holds, holdsPerPage)
	require.NotNil(t, page.NextCursor)
	next := read[holdPage](s, api+"/holds?cursor="+*page.NextCursor)
	require.NotEmpty(t, next.Holds)
	assert.NotEqual(t, page.Holds[holdsPerPage-1].ID, next.Holds[0].ID)
}
