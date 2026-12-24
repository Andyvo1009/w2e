package voucher

import (
	"errors"
	"net/http"
	"net/url"
	"strconv"
	"strings"
	"time"

	authhandler "github.com/Andyvo1009/w2e/backend/internal/auth/handler"
	"github.com/Andyvo1009/w2e/backend/internal/httpjson"
	"github.com/go-chi/chi/v5"
)

type ownedVoucherResponse struct {
	ID       string   `json:"id"`
	Partner  string   `json:"partner"`
	Title    string   `json:"title"`
	Category Category `json:"category"`
	Terms    string   `json:"terms"`
	ImageURL *string  `json:"image_url"`
}

type ownedRedemptionResponse struct {
	ID          string               `json:"id"`
	Voucher     ownedVoucherResponse `json:"voucher"`
	Code        string               `json:"code"`
	PointsPrice int32                `json:"points_price"`
	RedeemedAt  time.Time            `json:"redeemed_at"`
	ExpiresAt   time.Time            `json:"expires_at"`
	Status      string               `json:"status"` // active or expired
}

type ownedListResponse struct {
	Redemptions []ownedRedemptionResponse `json:"redemptions"`
	NextCursor  *string                   `json:"next_cursor"`
}

func (h *Handler) redemptions(w http.ResponseWriter, r *http.Request) {
	before, limit, ok := parseOwnedList(r.URL.Query())
	if !ok {
		httpjson.WriteError(w, http.StatusBadRequest, "invalid_request")
		return
	}
	user, _ := authhandler.UserFromContext(r.Context())
	page, next, err := h.service.Redemptions(r.Context(), user.ID, before, limit)
	if err != nil {
		httpjson.WriteError(w, http.StatusInternalServerError, "internal_error")
		return
	}
	response := ownedListResponse{Redemptions: make([]ownedRedemptionResponse, len(page))}
	for i, owned := range page {
		response.Redemptions[i] = toOwnedResponse(owned)
	}
	if next != nil {
		cursor := formatOwnedCursor(*next)
		response.NextCursor = &cursor
	}
	httpjson.Write(w, http.StatusOK, response)
}

func (h *Handler) redemption(w http.ResponseWriter, r *http.Request) {
	id := chi.URLParam(r, "id")
	if !uuidPattern.MatchString(id) {
		httpjson.WriteError(w, http.StatusNotFound, "redemption_not_found")
		return
	}
	user, _ := authhandler.UserFromContext(r.Context())
	owned, err := h.service.Redemption(r.Context(), user.ID, id)
	switch {
	case errors.Is(err, ErrRedemptionNotFound):
		httpjson.WriteError(w, http.StatusNotFound, "redemption_not_found")
	case err != nil:
		httpjson.WriteError(w, http.StatusInternalServerError, "internal_error")
	default:
		httpjson.Write(w, http.StatusOK, toOwnedResponse(owned))
	}
}

// parseOwnedList reads the optional cursor and limit. before is nil without a cursor.
func parseOwnedList(query url.Values) (before *RedemptionPosition, limit int, ok bool) {
	limit = defaultPageSize
	if query.Has("limit") {
		value, err := strconv.Atoi(query.Get("limit"))
		if err != nil || value < 1 || value > maxPageSize {
			return nil, 0, false
		}
		limit = value
	}
	if query.Has("cursor") {
		position, ok := parseOwnedCursor(query.Get("cursor"))
		if !ok {
			return nil, 0, false
		}
		before = &position
	}
	return before, limit, true
}

// An owned cursor is the redemption time in Unix microseconds and the redemption ID.
func formatOwnedCursor(position RedemptionPosition) string {
	return strconv.FormatInt(position.RedeemedAt.UnixMicro(), 10) + "_" + position.ID
}

func parseOwnedCursor(cursor string) (RedemptionPosition, bool) {
	micros, id, found := strings.Cut(cursor, "_")
	value, err := strconv.ParseInt(micros, 10, 64)
	if !found || err != nil || value < 1 || !uuidPattern.MatchString(id) {
		return RedemptionPosition{}, false
	}
	return RedemptionPosition{RedeemedAt: time.UnixMicro(value).UTC(), ID: id}, true
}

func toOwnedResponse(owned OwnedRedemption) ownedRedemptionResponse {
	status := "active"
	if owned.Expired {
		status = "expired"
	}
	return ownedRedemptionResponse{
		ID: owned.ID,
		Voucher: ownedVoucherResponse{
			ID:       owned.VoucherID,
			Partner:  owned.Partner,
			Title:    owned.Title,
			Category: owned.Category,
			Terms:    owned.Terms,
			ImageURL: owned.ImageURL,
		},
		Code:        owned.Code,
		PointsPrice: owned.PointsPrice,
		RedeemedAt:  owned.RedeemedAt.UTC(),
		ExpiresAt:   owned.ExpiresAt.UTC(),
		Status:      status,
	}
}
