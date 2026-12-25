package voucher

import (
	"errors"
	"net/http"
	"time"

	authhandler "github.com/Andyvo1009/w2e/backend/internal/auth/handler"
	"github.com/Andyvo1009/w2e/backend/internal/httpjson"
)

type redeemRequest struct {
	VoucherID      string `json:"voucher_id"`
	PointsPrice    int32  `json:"points_price"`
	IdempotencyKey string `json:"idempotency_key"`
}

type redemptionResponse struct {
	ID          string    `json:"id"`
	VoucherID   string    `json:"voucher_id"`
	Code        string    `json:"code"`
	PointsPrice int32     `json:"points_price"`
	RedeemedAt  time.Time `json:"redeemed_at"`
	ExpiresAt   time.Time `json:"expires_at"`
}

func (h *Handler) redeem(w http.ResponseWriter, r *http.Request) {
	var request redeemRequest
	if !httpjson.Read(w, r, &request) || request.PointsPrice < 1 ||
		!uuidPattern.MatchString(request.VoucherID) || !uuidPattern.MatchString(request.IdempotencyKey) {
		httpjson.WriteError(w, http.StatusBadRequest, "invalid_request")
		return
	}
	user, _ := authhandler.UserFromContext(r.Context())
	redemption, err := h.service.Redeem(r.Context(), user.ID, RedeemRequest(request))
	switch {
	case errors.Is(err, ErrNotFound):
		httpjson.WriteError(w, http.StatusNotFound, "voucher_not_found")
	case errors.Is(err, ErrLimitReached):
		httpjson.WriteError(w, http.StatusConflict, "redemption_limit_reached")
	case errors.Is(err, ErrPriceChanged):
		httpjson.WriteError(w, http.StatusConflict, "price_changed")
	case errors.Is(err, ErrStepsRequired):
		httpjson.WriteError(w, http.StatusConflict, "steps_required")
	case errors.Is(err, ErrInsufficientPoints):
		httpjson.WriteError(w, http.StatusConflict, "insufficient_points")
	case errors.Is(err, ErrSoldOut):
		httpjson.WriteError(w, http.StatusConflict, "sold_out")
	case errors.Is(err, ErrIdempotencyConflict):
		httpjson.WriteError(w, http.StatusConflict, "idempotency_conflict")
	case err != nil:
		httpjson.WriteError(w, http.StatusInternalServerError, "internal_error")
	default:
		httpjson.Write(w, http.StatusOK, redemptionResponse{
			ID:          redemption.ID,
			VoucherID:   redemption.VoucherID,
			Code:        redemption.Code,
			PointsPrice: redemption.PointsPrice,
			RedeemedAt:  redemption.RedeemedAt.UTC(),
			ExpiresAt:   redemption.ExpiresAt.UTC(),
		})
	}
}
