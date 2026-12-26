package admin

import (
	"errors"
	"net/http"
	"strconv"
	"time"

	"github.com/Andyvo1009/w2e/backend/internal/activity"
	"github.com/Andyvo1009/w2e/backend/internal/earning"
	"github.com/Andyvo1009/w2e/backend/internal/httpjson"
	"github.com/go-chi/chi/v5"
)

const holdsPerPage = 20

type holdResponse struct {
	ID     string `json:"id"`
	UserID string `json:"user_id"`
	Email  string `json:"email"`
	Date   string `json:"date"`
	Steps  int32  `json:"steps"`
	Points int32  `json:"points"`
	// RewardPoints are challenge rewards on hold that count this day.
	RewardPoints int64                   `json:"reward_points"`
	Flags        []activity.FlagResponse `json:"flags"`
	CreatedAt    time.Time               `json:"created_at"`
	ReleaseAt    time.Time               `json:"release_at"`
	Decision     *holdDecisionResponse   `json:"decision"`
}

type holdDecisionResponse struct {
	Decision   earning.Decision `json:"decision"`
	OperatorID *string          `json:"operator_id"` // null when released automatically
	Note       string           `json:"note"`
	CreatedAt  time.Time        `json:"created_at"`
}

// holds lists the days on hold, or the decided ones, with the flags behind them.
func (h *Handler) holds(w http.ResponseWriter, r *http.Request) {
	query := r.URL.Query()
	var decided bool
	switch query.Get("status") {
	case "", "open":
	case "decided":
		decided = true
	default:
		httpjson.WriteError(w, http.StatusBadRequest, "invalid_request")
		return
	}
	var cursor int64
	if query.Has("cursor") {
		var err error
		if cursor, err = strconv.ParseInt(query.Get("cursor"), 10, 64); err != nil || cursor < 1 {
			httpjson.WriteError(w, http.StatusBadRequest, "invalid_request")
			return
		}
	}
	// Read one extra hold to learn whether another page follows.
	holds, err := h.earning.Holds(r.Context(), decided, cursor, holdsPerPage+1)
	if err != nil {
		internalError(w, r, err)
		return
	}
	var next *string
	if len(holds) > holdsPerPage {
		holds = holds[:holdsPerPage]
		last := strconv.FormatInt(holds[holdsPerPage-1].ID, 10)
		next = &last
	}
	days := make([]activity.UserDay, len(holds))
	for i, hold := range holds {
		days[i] = activity.UserDay{UserID: hold.UserID, Day: hold.Day}
	}
	flags, err := h.activity.DayFlags(r.Context(), days)
	if err != nil {
		internalError(w, r, err)
		return
	}
	response := make([]holdResponse, len(holds))
	for i, hold := range holds {
		response[i] = holdResponse{
			ID: strconv.FormatInt(hold.ID, 10), UserID: hold.UserID, Email: hold.Email, Date: hold.Day.Format(time.DateOnly),
			Steps: hold.Steps, Points: hold.Points, RewardPoints: hold.RewardPoints, Flags: activity.NewFlagResponses(flags[days[i]]),
			CreatedAt: hold.CreatedAt.UTC(), ReleaseAt: hold.ReleaseAt.UTC(),
		}
		if d := hold.Decision; d != nil {
			response[i].Decision = &holdDecisionResponse{Decision: d.Decision, Note: d.Note, CreatedAt: d.CreatedAt.UTC()}
			if d.OperatorID != "" {
				response[i].Decision.OperatorID = &d.OperatorID
			}
		}
	}
	httpjson.Write(w, http.StatusOK, struct {
		Holds      []holdResponse `json:"holds"`
		NextCursor *string        `json:"next_cursor"`
	}{response, next})
}

// decideHold approves or rejects the points on hold. The first decision is final.
func (h *Handler) decideHold(w http.ResponseWriter, r *http.Request) {
	id, err := strconv.ParseInt(chi.URLParam(r, "id"), 10, 64)
	if err != nil {
		httpjson.WriteError(w, http.StatusNotFound, "hold_not_found")
		return
	}
	var request struct {
		Decision earning.Decision `json:"decision"`
		Note     string           `json:"note"`
	}
	if !httpjson.Read(w, r, &request) {
		httpjson.WriteError(w, http.StatusBadRequest, "invalid_request")
		return
	}
	err = h.earning.DecideHold(r.Context(), id, earning.HoldDecision{
		Decision: request.Decision, Note: request.Note, OperatorID: operatorID(r.Context()),
	})
	switch {
	case errors.Is(err, earning.ErrInvalidDecision):
		httpjson.WriteError(w, http.StatusBadRequest, "invalid_request")
	case errors.Is(err, earning.ErrInvalidNote):
		httpjson.WriteError(w, http.StatusBadRequest, "invalid_note")
	case errors.Is(err, earning.ErrHoldNotFound):
		httpjson.WriteError(w, http.StatusNotFound, "hold_not_found")
	case errors.Is(err, earning.ErrHoldDecided):
		httpjson.WriteError(w, http.StatusConflict, "hold_decided")
	case err != nil:
		internalError(w, r, err)
	default:
		w.WriteHeader(http.StatusNoContent)
	}
}
