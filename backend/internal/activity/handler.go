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
}

type syncRequest struct {
	Source   string `json:"source"`
	DeviceID string `json:"device_id"`
	Days     []struct {
		Date       string    `json:"date"`
		Steps      *int32    `json:"steps"`
		ObservedAt time.Time `json:"observed_at"`
	} `json:"days"`
}

type dayResponse struct {
	Date     string     `json:"date"`
	Steps    *int32     `json:"steps"`
	Points   *int32     `json:"points"`
	SyncedAt *time.Time `json:"synced_at"`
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
		reports[i] = Report{Day: date, Steps: *day.Steps, ObservedAt: day.ObservedAt}
	}

	user, _ := authhandler.UserFromContext(r.Context())
	totals, err := h.service.Sync(r.Context(), user.ID, request.Source, request.DeviceID, reports)
	switch {
	case errors.Is(err, ErrInvalidReport):
		httpjson.WriteError(w, http.StatusBadRequest, "invalid_step_report")
	case errors.Is(err, ErrConsentRequired):
		httpjson.WriteError(w, http.StatusForbidden, "consent_required")
	case err != nil:
		httpjson.WriteError(w, http.StatusInternalServerError, "internal_error")
	default:
		days := make([]dayResponse, len(totals))
		for i, total := range totals {
			days[i] = toResponse(total.Day, &total)
		}
		httpjson.Write(w, http.StatusOK, struct {
			Days []dayResponse `json:"days"`
		}{Days: days})
	}
}

func (h *Handler) dashboard(w http.ResponseWriter, r *http.Request) {
	user, _ := authhandler.UserFromContext(r.Context())
	day, total, err := h.service.Today(r.Context(), user.ID)
	if err != nil {
		httpjson.WriteError(w, http.StatusInternalServerError, "internal_error")
		return
	}
	httpjson.Write(w, http.StatusOK, toResponse(day, total))
}

func toResponse(day time.Time, summary *DaySummary) dayResponse {
	response := dayResponse{Date: day.Format(time.DateOnly)}
	if summary != nil {
		synced := summary.SyncedAt.UTC()
		response.Steps, response.Points, response.SyncedAt = &summary.Steps, summary.Points, &synced
	}
	return response
}
