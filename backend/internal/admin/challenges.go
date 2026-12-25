package admin

import (
	"errors"
	"net/http"
	"time"

	"github.com/Andyvo1009/w2e/backend/internal/challenge"
	"github.com/Andyvo1009/w2e/backend/internal/httpjson"
	"github.com/go-chi/chi/v5"
)

const challengesPerPage = 50

// challengeDetails are the parts of a challenge that operators can edit. Days are
// YYYY-MM-DD in Vietnam time.
type challengeDetails struct {
	Title        string `json:"title"`
	FirstDay     string `json:"first_day"`
	LastDay      string `json:"last_day"`
	TargetSteps  int32  `json:"target_steps"`
	RewardPoints *int32 `json:"reward_points"`
}

func (d challengeDetails) model() challenge.Details {
	// A day that cannot be read stays zero, which the service rejects.
	first, _ := time.Parse(time.DateOnly, d.FirstDay)
	last, _ := time.Parse(time.DateOnly, d.LastDay)
	return challenge.Details{Title: d.Title, FirstDay: first, LastDay: last, TargetSteps: d.TargetSteps, Reward: d.RewardPoints}
}

type challengeResponse struct {
	ID string `json:"id"`
	challengeDetails
	Active        bool             `json:"active"`
	Status        challenge.Status `json:"status"`
	Started       bool             `json:"started"` // only the title can change, and it can be turned off
	RewardedUsers int              `json:"rewarded_users"`
}

func newChallengeResponse(c challenge.Listed) challengeResponse {
	return challengeResponse{
		ID: c.ID,
		challengeDetails: challengeDetails{
			Title: c.Title, FirstDay: c.FirstDay.Format(time.DateOnly), LastDay: c.LastDay.Format(time.DateOnly),
			TargetSteps: c.TargetSteps, RewardPoints: c.Reward,
		},
		Active: c.Active, Status: c.Status, Started: c.Status.Started(), RewardedUsers: c.Rewarded,
	}
}

func (h *Handler) listChallenges(w http.ResponseWriter, r *http.Request) {
	page, ok := readPage(r)
	if !ok {
		httpjson.WriteError(w, http.StatusBadRequest, "invalid_request")
		return
	}
	challenges, more, err := h.challenges.List(r.Context(), page, challengesPerPage)
	if err != nil {
		internalError(w, r, err)
		return
	}
	response := struct {
		Challenges []challengeResponse `json:"challenges"`
		NextPage   *int                `json:"next_page"`
	}{Challenges: make([]challengeResponse, len(challenges))}
	if next := page + 1; more {
		response.NextPage = &next
	}
	for i, c := range challenges {
		response.Challenges[i] = newChallengeResponse(c)
	}
	httpjson.Write(w, http.StatusOK, response)
}

func (h *Handler) challenge(w http.ResponseWriter, r *http.Request) {
	c, err := h.challenges.Get(r.Context(), chi.URLParam(r, "id"))
	if err != nil {
		finishChallenge(w, r, err)
		return
	}
	httpjson.Write(w, http.StatusOK, newChallengeResponse(c))
}

func (h *Handler) createChallenge(w http.ResponseWriter, r *http.Request) {
	var request struct {
		ID string `json:"id"`
		challengeDetails
	}
	if !httpjson.Read(w, r, &request) {
		httpjson.WriteError(w, http.StatusBadRequest, "invalid_request")
		return
	}
	finishChallenge(w, r, h.challenges.Create(r.Context(), request.ID, request.model()))
}

func (h *Handler) updateChallenge(w http.ResponseWriter, r *http.Request) {
	var request challengeDetails
	if !httpjson.Read(w, r, &request) {
		httpjson.WriteError(w, http.StatusBadRequest, "invalid_request")
		return
	}
	finishChallenge(w, r, h.challenges.Update(r.Context(), chi.URLParam(r, "id"), request.model()))
}

func (h *Handler) setChallengeActive(w http.ResponseWriter, r *http.Request) {
	var request struct {
		Active *bool `json:"active"`
	}
	if !httpjson.Read(w, r, &request) || request.Active == nil {
		httpjson.WriteError(w, http.StatusBadRequest, "invalid_request")
		return
	}
	finishChallenge(w, r, h.challenges.SetActive(r.Context(), chi.URLParam(r, "id"), *request.Active))
}

// finishChallenge answers a change to a challenge.
func finishChallenge(w http.ResponseWriter, r *http.Request, err error) {
	var invalid challenge.InvalidFieldsError
	switch {
	case errors.As(err, &invalid):
		httpjson.Write(w, http.StatusBadRequest, struct {
			Code   string            `json:"code"`
			Fields []challenge.Field `json:"fields"`
		}{"invalid_fields", invalid})
	case errors.Is(err, challenge.ErrNotFound):
		httpjson.WriteError(w, http.StatusNotFound, "challenge_not_found")
	case errors.Is(err, challenge.ErrStarted):
		httpjson.WriteError(w, http.StatusConflict, "challenge_started")
	case errors.Is(err, challenge.ErrFirstDayPassed):
		httpjson.WriteError(w, http.StatusConflict, "first_day_passed")
	case errors.Is(err, challenge.ErrOverlap):
		httpjson.WriteError(w, http.StatusConflict, "challenge_overlap")
	case err != nil:
		internalError(w, r, err)
	default:
		w.WriteHeader(http.StatusNoContent)
	}
}
