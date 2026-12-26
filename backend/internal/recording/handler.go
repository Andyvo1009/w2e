package recording

import (
	"encoding/json"
	"errors"
	"net/http"
	"net/url"
	"strconv"
	"strings"
	"time"
	"uuid"

	authhandler "github.com/Andyvo1009/w2e/backend/internal/auth/handler"
	"github.com/Andyvo1009/w2e/backend/internal/auth/service"
	"github.com/Andyvo1009/w2e/backend/internal/httpjson"
	"github.com/Andyvo1009/w2e/backend/internal/ratelimit"
	"github.com/go-chi/chi/v5"
)

const (
	// maxUploadSize fits MaxPoints points with room to spare.
	maxUploadSize   = 2 << 20
	defaultPageSize = 20
	maxPageSize     = 50
	// uploadTime replaces the server's shorter timeouts, so a long recording can
	// arrive over a slow mobile connection.
	uploadTime = time.Minute
)

type Handler struct {
	service *Service
}

func NewHandler(service *Service) *Handler {
	return &Handler{service: service}
}

func (h *Handler) Register(r chi.Router) {
	r.With(ratelimit.PerUser(10, time.Minute)).Post("/recordings", h.create)
	r.Get("/recordings", h.list)
	r.Get("/recordings/{id}", h.get)
	r.Delete("/recordings/{id}", h.remove)
	r.Get("/me/recording-consent", h.consent)
	r.Put("/me/recording-consent", h.updateConsent)
}

type pointRequest struct {
	RecordedAt     time.Time `json:"recorded_at"`
	Latitude       *float64  `json:"latitude"`
	Longitude      *float64  `json:"longitude"`
	AccuracyMeters *float64  `json:"accuracy_meters"`
	AltitudeMeters *float64  `json:"altitude_meters"`
	SpeedMPS       *float64  `json:"speed_mps"`
	// Segment numbers the stretches between pauses, from 1; omitted means 1.
	Segment *int `json:"segment"`
}

type uploadRequest struct {
	ID        string    `json:"id"`
	StartedAt time.Time `json:"started_at"`
	EndedAt   time.Time `json:"ended_at"`
	// Kind is ignored. Older apps let the user choose it and still send it.
	Kind json.RawMessage `json:"kind"`
	// ActiveSeconds is the app's timer, pauses left out; omitted means from the points.
	ActiveSeconds *int           `json:"active_seconds"`
	Points        []pointRequest `json:"points"`
}

type summaryResponse struct {
	ID              string    `json:"id"`
	Kind            Kind      `json:"kind"`
	StartedAt       time.Time `json:"started_at"`
	EndedAt         time.Time `json:"ended_at"`
	DurationSeconds int64     `json:"duration_seconds"` // from started_at to ended_at, pauses included
	ActiveSeconds   int32     `json:"active_seconds"`   // pauses left out
	MovingSeconds   int32     `json:"moving_seconds"`
	DistanceMeters  int32     `json:"distance_meters"`
	Quality         Quality   `json:"quality"`
	PointsReceived  int32     `json:"points_received"`
	PointsKept      int32     `json:"points_kept"`
	// RouteStatus is stored, none (too few usable points) or deleted (retention ended).
	RouteStatus    string    `json:"route_status"`
	RouteExpiresAt time.Time `json:"route_expires_at"`
}

type recordingResponse struct {
	summaryResponse
	Route json.RawMessage `json:"route"` // GeoJSON MultiLineString, one line per segment, or null
}

func (h *Handler) create(w http.ResponseWriter, r *http.Request) {
	// Test recorders do not support deadlines; the server's own timeouts then stay.
	deadlines, now := http.NewResponseController(w), time.Now()
	_ = deadlines.SetReadDeadline(now.Add(uploadTime))
	_ = deadlines.SetWriteDeadline(now.Add(uploadTime + 30*time.Second))
	var request uploadRequest
	if !httpjson.ReadLimit(w, r, &request, maxUploadSize) || request.StartedAt.IsZero() || request.EndedAt.IsZero() {
		httpjson.WriteError(w, http.StatusBadRequest, "invalid_request")
		return
	}
	upload := Upload{ID: request.ID, StartedAt: request.StartedAt, EndedAt: request.EndedAt, ActiveSeconds: request.ActiveSeconds}
	for _, p := range request.Points {
		if p.RecordedAt.IsZero() || p.Latitude == nil || p.Longitude == nil || p.AccuracyMeters == nil {
			httpjson.WriteError(w, http.StatusBadRequest, "invalid_request")
			return
		}
		segment := 1
		if p.Segment != nil {
			segment = *p.Segment
		}
		upload.Points = append(upload.Points, Point{
			RecordedAt: p.RecordedAt, Latitude: *p.Latitude, Longitude: *p.Longitude,
			AccuracyMeters: *p.AccuracyMeters, AltitudeMeters: p.AltitudeMeters, SpeedMPS: p.SpeedMPS,
			Segment: segment,
		})
	}
	user, _ := authhandler.UserFromContext(r.Context())
	summary, err := h.service.Save(r.Context(), user.ID, upload)
	switch {
	case errors.Is(err, ErrInvalid):
		httpjson.WriteError(w, http.StatusBadRequest, "invalid_request")
	case errors.Is(err, ErrConsentRequired):
		httpjson.WriteError(w, http.StatusForbidden, "consent_required")
	case errors.Is(err, ErrIDConflict):
		httpjson.WriteError(w, http.StatusConflict, "idempotency_conflict")
	case err != nil:
		httpjson.WriteError(w, http.StatusInternalServerError, "internal_error")
	default:
		httpjson.Write(w, http.StatusOK, toSummaryResponse(summary))
	}
}

func (h *Handler) list(w http.ResponseWriter, r *http.Request) {
	before, limit, ok := parseList(r.URL.Query())
	if !ok {
		httpjson.WriteError(w, http.StatusBadRequest, "invalid_request")
		return
	}
	user, _ := authhandler.UserFromContext(r.Context())
	page, next, err := h.service.Recordings(r.Context(), user.ID, before, limit)
	if err != nil {
		httpjson.WriteError(w, http.StatusInternalServerError, "internal_error")
		return
	}
	response := struct {
		Recordings []summaryResponse `json:"recordings"`
		NextCursor *string           `json:"next_cursor"`
	}{Recordings: make([]summaryResponse, len(page))}
	for i, summary := range page {
		response.Recordings[i] = toSummaryResponse(summary)
	}
	if next != nil {
		cursor := strconv.FormatInt(next.StartedAt.UnixMicro(), 10) + "_" + next.ID
		response.NextCursor = &cursor
	}
	httpjson.Write(w, http.StatusOK, response)
}

func (h *Handler) get(w http.ResponseWriter, r *http.Request) {
	id := chi.URLParam(r, "id")
	if _, err := uuid.Parse(id); err != nil {
		httpjson.WriteError(w, http.StatusNotFound, "recording_not_found")
		return
	}
	user, _ := authhandler.UserFromContext(r.Context())
	recording, err := h.service.Recording(r.Context(), user.ID, id)
	switch {
	case errors.Is(err, ErrNotFound):
		httpjson.WriteError(w, http.StatusNotFound, "recording_not_found")
	case err != nil:
		httpjson.WriteError(w, http.StatusInternalServerError, "internal_error")
	default:
		route := recording.Route
		if route == nil {
			route = json.RawMessage("null")
		}
		httpjson.Write(w, http.StatusOK, recordingResponse{toSummaryResponse(recording.Summary), route})
	}
}

func (h *Handler) remove(w http.ResponseWriter, r *http.Request) {
	id := chi.URLParam(r, "id")
	if _, err := uuid.Parse(id); err != nil {
		httpjson.WriteError(w, http.StatusNotFound, "recording_not_found")
		return
	}
	user, _ := authhandler.UserFromContext(r.Context())
	err := h.service.Delete(r.Context(), user.ID, id)
	switch {
	case errors.Is(err, ErrNotFound):
		httpjson.WriteError(w, http.StatusNotFound, "recording_not_found")
	case err != nil:
		httpjson.WriteError(w, http.StatusInternalServerError, "internal_error")
	default:
		w.WriteHeader(http.StatusNoContent)
	}
}

func (h *Handler) consent(w http.ResponseWriter, r *http.Request) {
	user, _ := authhandler.UserFromContext(r.Context())
	consent, err := h.service.Consent(r.Context(), user.ID)
	writeConsent(w, consent, err)
}

func (h *Handler) updateConsent(w http.ResponseWriter, r *http.Request) {
	var request struct {
		Granted       *bool `json:"granted"`
		PolicyVersion *int  `json:"policy_version"`
	}
	if !httpjson.Read(w, r, &request) || request.Granted == nil {
		httpjson.WriteError(w, http.StatusBadRequest, "invalid_request")
		return
	}
	user, _ := authhandler.UserFromContext(r.Context())
	consent, err := h.service.UpdateConsent(r.Context(), user.ID, *request.Granted, request.PolicyVersion)
	writeConsent(w, consent, err)
}

func writeConsent(w http.ResponseWriter, consent Consent, err error) {
	switch {
	case errors.Is(err, ErrInvalidConsentVersion):
		httpjson.WriteError(w, http.StatusBadRequest, "invalid_consent_version")
	case errors.Is(err, service.ErrInvalidSession):
		httpjson.WriteError(w, http.StatusUnauthorized, "invalid_session")
	case err != nil:
		httpjson.WriteError(w, http.StatusInternalServerError, "internal_error")
	default:
		httpjson.Write(w, http.StatusOK, consent)
	}
}

// parseList reads the optional cursor, the start time in Unix microseconds and
// the recording ID, and limit.
func parseList(query url.Values) (before *Position, limit int, ok bool) {
	limit = defaultPageSize
	if query.Has("limit") {
		value, err := strconv.Atoi(query.Get("limit"))
		if err != nil || value < 1 || value > maxPageSize {
			return nil, 0, false
		}
		limit = value
	}
	if query.Has("cursor") {
		micros, id, found := strings.Cut(query.Get("cursor"), "_")
		value, err := strconv.ParseInt(micros, 10, 64)
		if _, idErr := uuid.Parse(id); !found || err != nil || value < 1 || idErr != nil {
			return nil, 0, false
		}
		before = &Position{StartedAt: time.UnixMicro(value).UTC(), ID: id}
	}
	return before, limit, true
}

func toSummaryResponse(s Summary) summaryResponse {
	status := "stored"
	switch {
	case s.RouteDeleted:
		status = "deleted"
	case s.Quality == QualityNone:
		status = "none"
	}
	return summaryResponse{
		ID: s.ID, Kind: s.Kind, StartedAt: s.StartedAt.UTC(), EndedAt: s.EndedAt.UTC(),
		DurationSeconds: int64(s.EndedAt.Sub(s.StartedAt) / time.Second),
		ActiveSeconds:   s.ActiveSeconds,
		MovingSeconds:   s.MovingSeconds, DistanceMeters: s.DistanceMeters, Quality: s.Quality,
		PointsReceived: s.PointsReceived, PointsKept: s.PointsKept,
		RouteStatus: status, RouteExpiresAt: s.RouteExpiresAt.UTC(),
	}
}
