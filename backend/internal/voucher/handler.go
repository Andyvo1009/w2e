package voucher

import (
	"errors"
	"net/http"
	"net/url"
	"regexp"
	"strconv"
	"strings"
	"time"

	authhandler "github.com/Andyvo1009/w2e/backend/internal/auth/handler"
	"github.com/Andyvo1009/w2e/backend/internal/httpjson"
	"github.com/Andyvo1009/w2e/backend/internal/ratelimit"
	"github.com/go-chi/chi/v5"
)

const (
	defaultPageSize = 20
	maxPageSize     = 50
)

var uuidPattern = regexp.MustCompile(`^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$`)

type Handler struct {
	service *Service
}

func NewHandler(service *Service) *Handler {
	return &Handler{service: service}
}

// Register expects r to require an authenticated session.
func (h *Handler) Register(r chi.Router) {
	r.Get("/vouchers", h.list)
	r.Get("/vouchers/{id}", h.get)
	r.With(ratelimit.PerUser(10, time.Minute)).Post("/redemptions", h.redeem)
	r.Get("/redemptions", h.redemptions)
	r.Get("/redemptions/{id}", h.redemption)
}

type voucherResponse struct {
	ID          string     `json:"id"`
	Partner     string     `json:"partner"`
	Title       string     `json:"title"`
	Description string     `json:"description"`
	Category    Category   `json:"category"`
	PointsPrice int32      `json:"points_price"`
	Terms       string     `json:"terms"`
	ValidDays   int32      `json:"valid_days"`
	ImageURL    *string    `json:"image_url"`
	EndsAt      *time.Time `json:"ends_at"`
	Available   bool       `json:"available"`
	// UserLimit is null when the user can redeem the voucher any number of times.
	UserLimit *int32 `json:"limit_per_user"`
	Redeemed  int    `json:"redeemed_count"`
	// Unlock is null when the voucher only costs points.
	Unlock *unlockResponse `json:"unlock"`
}

type unlockResponse struct {
	RequiredSteps int32  `json:"required_steps"`
	Steps         int64  `json:"steps"`
	FirstDay      string `json:"first_day"`
}

type listResponse struct {
	Vouchers   []voucherResponse `json:"vouchers"`
	NextCursor *string           `json:"next_cursor"`
}

func (h *Handler) list(w http.ResponseWriter, r *http.Request) {
	category, after, limit, ok := parseList(r.URL.Query())
	if !ok {
		httpjson.WriteError(w, http.StatusBadRequest, "invalid_request")
		return
	}
	user, _ := authhandler.UserFromContext(r.Context())
	page, next, err := h.service.List(r.Context(), user.ID, category, after, limit)
	if err != nil {
		httpjson.WriteError(w, http.StatusInternalServerError, "internal_error")
		return
	}
	response := listResponse{Vouchers: make([]voucherResponse, len(page))}
	for i, voucher := range page {
		response.Vouchers[i] = toResponse(voucher)
	}
	if next != nil {
		cursor := formatCursor(*next)
		response.NextCursor = &cursor
	}
	httpjson.Write(w, http.StatusOK, response)
}

func (h *Handler) get(w http.ResponseWriter, r *http.Request) {
	id := chi.URLParam(r, "id")
	if !uuidPattern.MatchString(id) {
		httpjson.WriteError(w, http.StatusNotFound, "voucher_not_found")
		return
	}
	user, _ := authhandler.UserFromContext(r.Context())
	voucher, err := h.service.Get(r.Context(), user.ID, id)
	switch {
	case errors.Is(err, ErrNotFound):
		httpjson.WriteError(w, http.StatusNotFound, "voucher_not_found")
	case err != nil:
		httpjson.WriteError(w, http.StatusInternalServerError, "internal_error")
	default:
		httpjson.Write(w, http.StatusOK, toResponse(voucher))
	}
}

// parseList reads the optional category, cursor and limit.
func parseList(query url.Values) (category Category, after *Position, limit int, ok bool) {
	limit = defaultPageSize
	if query.Has("limit") {
		value, err := strconv.Atoi(query.Get("limit"))
		if err != nil || value < 1 || value > maxPageSize {
			return "", nil, 0, false
		}
		limit = value
	}
	if query.Has("category") {
		category = Category(query.Get("category"))
		if !category.valid() {
			return "", nil, 0, false
		}
	}
	if query.Has("cursor") {
		position, ok := parseCursor(query.Get("cursor"))
		if !ok {
			return "", nil, 0, false
		}
		after = &position
	}
	return category, after, limit, true
}

func formatCursor(position Position) string {
	return strconv.Itoa(int(position.PointsPrice)) + "_" + position.ID
}

func parseCursor(cursor string) (Position, bool) {
	price, id, found := strings.Cut(cursor, "_")
	value, err := strconv.ParseInt(price, 10, 32)
	if !found || err != nil || value < 1 || !uuidPattern.MatchString(id) {
		return Position{}, false
	}
	return Position{PointsPrice: int32(value), ID: id}, true
}

func toResponse(voucher Voucher) voucherResponse {
	response := voucherResponse{
		ID:          voucher.ID,
		Partner:     voucher.Partner,
		Title:       voucher.Title,
		Description: voucher.Description,
		Category:    voucher.Category,
		PointsPrice: voucher.PointsPrice,
		Terms:       voucher.Terms,
		ValidDays:   voucher.ValidDays,
		ImageURL:    voucher.ImageURL,
		Available:   voucher.Available,
		UserLimit:   voucher.UserLimit,
		Redeemed:    voucher.Redeemed,
	}
	if voucher.EndsAt != nil {
		endsAt := voucher.EndsAt.UTC()
		response.EndsAt = &endsAt
	}
	if voucher.RequiredSteps != nil && voucher.Steps != nil {
		response.Unlock = &unlockResponse{
			RequiredSteps: *voucher.RequiredSteps, Steps: *voucher.Steps, FirstDay: voucher.StepsFrom.Format(time.DateOnly),
		}
	}
	return response
}
