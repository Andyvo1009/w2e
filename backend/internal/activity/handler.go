package activity

import (
	"errors"
	"net/http"
	"regexp"
	"time"

	authhandler "github.com/Andyvo1009/w2e/backend/internal/auth/handler"
	"github.com/Andyvo1009/w2e/backend/internal/httpjson"
	"github.com/Andyvo1009/w2e/backend/internal/ratelimit"
	"github.com/go-chi/chi/v5"
)

var uuidPattern = regexp.MustCompile(`^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$`)

type Handler struct {
	service *Service
}

func NewHandler(service *Service) *Handler {
	return &Handler{service: service}
}

func (h *Handler) Register(r chi.Router) {
	r.With(ratelimit.PerUser(30, time.Minute)).Post("/health/sync", h.sync)
	r.Get("/dashboard", h.dashboard)
	r.Get("/streak", h.streak)
}

type syncRequest struct {
	Source   string `json:"source"`
	DeviceID string `json:"device_id"`
	Days     []struct {
		Date        string    `json:"date"`
		Steps       *int32    `json:"steps"`
		ManualSteps *int32    `json:"manual_steps"`
		ObservedAt  time.Time `json:"observed_at"`
	} `json:"days"`
}

type dayResponse struct {
	Date     string     `json:"date"`
	Steps    *int32     `json:"steps"`
	Points   *int32     `json:"points"`
	SyncedAt *time.Time `json:"synced_at"`
}

type dashboardResponse struct {
	dayResponse
	EarningOnHold bool  `json:"earning_on_hold"`
	HeldPoints    int64 `json:"held_points"`
}

type rejectedDay struct {
	Date   string       `json:"date"`
	Reason RejectReason `json:"reason"`
}

type syncResponse struct {
	Days     []dayResponse `json:"days"`
	Rejected []rejectedDay `json:"rejected"`
}

func (h *Handler) sync(w http.ResponseWriter, r *http.Request) {
	var request syncRequest
	if !httpjson.Read(w, r, &request) || !uuidPattern.MatchString(request.DeviceID) {
		httpjson.WriteError(w, http.StatusBadRequest, "invalid_request")
		return
	}
	reports := make([]Report, len(request.Days))
	for i, day := range request.Days {
		date, err := time.Parse(time.DateOnly, day.Date)
		if err != nil || day.Steps == nil {
			httpjson.WriteError(w, http.StatusBadRequest, "invalid_request")
			return
		}
		reports[i] = Report{Day: date, Steps: *day.Steps, ManualSteps: day.ManualSteps, ObservedAt: day.ObservedAt}
	}

	user, _ := authhandler.UserFromContext(r.Context())
	result, err := h.service.Sync(r.Context(), user.ID, request.Source, request.DeviceID, reports)
	switch {
	case errors.Is(err, ErrInvalidReport):
		httpjson.WriteError(w, http.StatusBadRequest, "invalid_step_report")
	case errors.Is(err, ErrConsentRequired):
		httpjson.WriteError(w, http.StatusForbidden, "consent_required")
	case err != nil:
		httpjson.WriteError(w, http.StatusInternalServerError, "internal_error")
	default:
		httpjson.Write(w, http.StatusOK, toSyncResponse(result))
	}
}

func (h *Handler) dashboard(w http.ResponseWriter, r *http.Request) {
	user, _ := authhandler.UserFromContext(r.Context())
	day, total, err := h.service.Today(r.Context(), user.ID)
	if err != nil {
		httpjson.WriteError(w, http.StatusInternalServerError, "internal_error")
		return
	}
	hold, err := h.service.Hold(r.Context(), user.ID)
	if err != nil {
		httpjson.WriteError(w, http.StatusInternalServerError, "internal_error")
		return
	}
	httpjson.Write(w, http.StatusOK, dashboardResponse{
		dayResponse: toResponse(day, total), EarningOnHold: hold.Active, HeldPoints: hold.Points,
	})
}

type goalDayResponse struct {
	Date    string `json:"date"`
	Steps   *int32 `json:"steps"`
	Goal    int32  `json:"goal"`
	Reached bool   `json:"reached"`
}

type streakResponse struct {
	CurrentStreak int32             `json:"current_streak"`
	LongestStreak int32             `json:"longest_streak"`
	TodayDone     bool              `json:"today_done"`
	Days          []goalDayResponse `json:"days"`
}

func (h *Handler) streak(w http.ResponseWriter, r *http.Request) {
	user, _ := authhandler.UserFromContext(r.Context())
	streak, err := h.service.Streak(r.Context(), user.ID)
	if err != nil {
		httpjson.WriteError(w, http.StatusInternalServerError, "internal_error")
		return
	}
	response := streakResponse{
		CurrentStreak: streak.Current, LongestStreak: streak.Longest, Days: make([]goalDayResponse, len(streak.Week)),
	}
	for i, day := range streak.Week {
		response.Days[i] = goalDayResponse{
			Date: day.Day.Format(time.DateOnly), Steps: day.Steps, Goal: day.Goal, Reached: day.reached(),
		}
		response.TodayDone = day.reached() // today is last
	}
	httpjson.Write(w, http.StatusOK, response)
}

func toSyncResponse(result SyncResult) syncResponse {
	response := syncResponse{
		Days:     make([]dayResponse, len(result.Days)),
		Rejected: make([]rejectedDay, len(result.Rejected)),
	}
	for i, day := range result.Days {
		response.Days[i] = toResponse(day.Day, &day)
	}
	for i, rejection := range result.Rejected {
		response.Rejected[i] = rejectedDay{Date: rejection.Day.Format(time.DateOnly), Reason: rejection.Reason}
	}
	return response
}

func toResponse(day time.Time, summary *DaySummary) dayResponse {
	response := dayResponse{Date: day.Format(time.DateOnly)}
	if summary != nil {
		synced := summary.SyncedAt.UTC()
		response.Steps, response.Points, response.SyncedAt = &summary.Steps, summary.Points, &synced
	}
	return response
}
