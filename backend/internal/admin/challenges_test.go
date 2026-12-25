package admin

import (
	"context"
	"net/http"
	"testing"
	"time"
	"uuid"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestManageChallenges(t *testing.T) {
	s := newSite(t)
	s.signInOperator()
	location, err := time.LoadLocation("Asia/Ho_Chi_Minh")
	require.NoError(t, err)
	today := time.Now().In(location)
	id := uuid.New().String()
	path := api + "/challenges/" + id
	t.Cleanup(func() {
		_, err := s.pool.Exec(context.Background(), "DELETE FROM challenges WHERE id = $1", id)
		assert.NoError(t, err)
	})

	body := object{"id": id, "title": "", "first_day": "soon", "last_day": "", "target_steps": 0, "reward_points": 0}
	assert.JSONEq(t, `{"code":"invalid_fields","fields":["title","first_day","target_steps","reward_points"]}`,
		s.change(http.MethodPost, api+"/challenges", body, http.StatusBadRequest))
	body = object{
		"id": id, "title": "Tuần đi bộ", "first_day": today.Format(time.DateOnly), "last_day": today.AddDate(0, 0, 6).Format(time.DateOnly),
		"target_steps": 3_000_000, "reward_points": 200,
	}
	s.change(http.MethodPost, api+"/challenges", body, http.StatusNoContent)
	s.change(http.MethodPost, api+"/challenges", body, http.StatusNoContent) // a repeated request
	saved := read[challengeResponse](s, path)
	assert.EqualValues(t, "off", saved.Status)
	assert.Equal(t, body["first_day"], saved.FirstDay)
	assert.False(t, saved.Started)

	delete(body, "id")
	body["reward_points"] = nil
	s.change(http.MethodPut, path, body, http.StatusNoContent)
	assert.Nil(t, read[challengeResponse](s, path).RewardPoints)
	s.change(http.MethodPut, path+"/active", object{}, http.StatusBadRequest)
	s.change(http.MethodPut, path+"/active", object{"active": true}, http.StatusNoContent)
	saved = read[challengeResponse](s, path)
	assert.EqualValues(t, "active", saved.Status)
	assert.True(t, saved.Started)

	body["target_steps"] = 5_000
	assert.JSONEq(t, `{"code":"challenge_started"}`, s.change(http.MethodPut, path, body, http.StatusConflict))
	s.change(http.MethodPut, path+"/active", object{"active": false}, http.StatusNoContent)
	assert.JSONEq(t, `{"code":"challenge_started"}`, s.change(http.MethodPut, path+"/active", object{"active": true}, http.StatusConflict))

	list := read[struct {
		Challenges []challengeResponse `json:"challenges"`
	}](s, api+"/challenges")
	assert.NotEmpty(t, list.Challenges)
	s.get(api+"/challenges?page=0", http.StatusBadRequest)
	assert.JSONEq(t, `{"code":"challenge_not_found"}`, s.get(api+"/challenges/"+uuid.New().String(), http.StatusNotFound))
}
