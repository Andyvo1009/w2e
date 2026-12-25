package activity

import (
	"errors"
	"math"
	"net/http"
	"net/url"
	"strconv"
	"time"
	"unicode/utf8"

	authhandler "github.com/Andyvo1009/w2e/backend/internal/auth/handler"
	"github.com/Andyvo1009/w2e/backend/internal/httpjson"
	"github.com/go-chi/chi/v5"
)

const (
	defaultFlagPage = 20
	maxFlagPage     = 50
	maxNoteLength   = 500
)

// RegisterAdmin expects r to require an operator session.
func (h *Handler) RegisterAdmin(r chi.Router) {
	r.Get("/step-flags", h.flags)
	r.Post("/step-flags/{id}/reviews", h.review)
}

type reviewResponse struct {
	OperatorID string    `json:"operator_id"`
	Decision   Decision  `json:"decision"`
	Note       string    `json:"note"`
	CreatedAt  time.Time `json:"created_at"`
}

// FlagResponse is a flag as the operator endpoints return it.
type FlagResponse struct {
	ID        string          `json:"id"`
	UserID    string          `json:"user_id"`
	Date      string          `json:"date"`
	Rule      Rule            `json:"rule"`
	Steps     int32           `json:"steps"`
	Rejected  bool            `json:"rejected"`
	CreatedAt time.Time       `json:"created_at"`
	Review    *reviewResponse `json:"review"`
	// GPS rules only: the recording behind the flag, and what the rule measured.
	RecordingID *string  `json:"recording_id,omitempty"`
	Measured    *float64 `json:"measured,omitempty"`
}

func (h *Handler) flags(w http.ResponseWriter, r *http.Request) {
	reviewed, before, limit, ok := parseFlagQuery(r.URL.Query())
	if !ok {
		httpjson.WriteError(w, http.StatusBadRequest, "invalid_request")
		return
	}
	// Read one extra flag to learn whether another page follows.
	flags, err := h.service.Flags(r.Context(), reviewed, before, limit+1)
	if err != nil {
		httpjson.WriteError(w, http.StatusInternalServerError, "internal_error")
		return
	}
	var next *string
	if len(flags) > limit {
		flags = flags[:limit]
		cursor := strconv.FormatInt(flags[limit-1].ID, 10)
		next = &cursor
	}
	httpjson.Write(w, http.StatusOK, struct {
		Flags      []FlagResponse `json:"flags"`
		NextCursor *string        `json:"next_cursor"`
	}{NewFlagResponses(flags), next})
}

func NewFlagResponses(flags []Flag) []FlagResponse {
	response := make([]FlagResponse, len(flags))
	for i, flag := range flags {
		response[i] = FlagResponse{
			ID: strconv.FormatInt(flag.ID, 10), UserID: flag.UserID, Date: flag.Day.Format(time.DateOnly),
			Rule: flag.Rule, Steps: flag.Steps, Rejected: flag.Rule.rejects(), CreatedAt: flag.CreatedAt.UTC(),
			RecordingID: flag.RecordingID, Measured: flag.Measured,
		}
		if flag.Review != nil {
			review := toReviewResponse(*flag.Review)
			response[i].Review = &review
		}
	}
	return response
}

func (h *Handler) review(w http.ResponseWriter, r *http.Request) {
	var request struct {
		Decision Decision `json:"decision"`
		Note     string   `json:"note"`
	}
	flagID, err := strconv.ParseInt(chi.URLParam(r, "id"), 10, 64)
	if err != nil {
		httpjson.WriteError(w, http.StatusNotFound, "flag_not_found")
		return
	}
	if !httpjson.Read(w, r, &request) || utf8.RuneCountInString(request.Note) > maxNoteLength ||
		(request.Decision != DecisionCleared && request.Decision != DecisionConfirmed) {
		httpjson.WriteError(w, http.StatusBadRequest, "invalid_request")
		return
	}
	operator, _ := authhandler.UserFromContext(r.Context())
	review, err := h.service.ReviewFlag(r.Context(), flagID, Review{
		OperatorID: operator.ID, Decision: request.Decision, Note: request.Note,
	})
	switch {
	case errors.Is(err, ErrFlagNotFound):
		httpjson.WriteError(w, http.StatusNotFound, "flag_not_found")
	case errors.Is(err, ErrInvalidReview):
		httpjson.WriteError(w, http.StatusBadRequest, "invalid_request")
	case err != nil:
		httpjson.WriteError(w, http.StatusInternalServerError, "internal_error")
	default:
		httpjson.Write(w, http.StatusOK, toReviewResponse(review))
	}
}

func toReviewResponse(review Review) reviewResponse {
	return reviewResponse{review.OperatorID, review.Decision, review.Note, review.CreatedAt.UTC()}
}

// parseFlagQuery reads the optional status, cursor and limit.
func parseFlagQuery(query url.Values) (reviewed bool, before int64, limit int, ok bool) {
	before, limit = math.MaxInt64, defaultFlagPage
	switch query.Get("status") {
	case "", "open":
	case "reviewed":
		reviewed = true
	default:
		return false, 0, 0, false
	}
	if query.Has("limit") {
		value, err := strconv.Atoi(query.Get("limit"))
		if err != nil || value < 1 || value > maxFlagPage {
			return false, 0, 0, false
		}
		limit = value
	}
	if query.Has("cursor") {
		value, err := strconv.ParseInt(query.Get("cursor"), 10, 64)
		if err != nil || value < 1 {
			return false, 0, 0, false
		}
		before = value
	}
	return reviewed, before, limit, true
}
