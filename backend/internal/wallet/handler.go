package wallet

import (
	"context"
	"net/http"
	"net/url"
	"strconv"
	"time"

	authhandler "github.com/Andyvo1009/w2e/backend/internal/auth/handler"
	"github.com/Andyvo1009/w2e/backend/internal/httpjson"
	"github.com/go-chi/chi/v5"
)

const (
	defaultPageSize = 20
	maxPageSize     = 50
)

// HoldReader reports whether a user's earning is on hold.
type HoldReader interface {
	Hold(ctx context.Context, userID string) (Hold, error)
}

type Handler struct {
	service *Service
	holds   HoldReader
}

func NewHandler(service *Service, holds HoldReader) *Handler {
	return &Handler{service: service, holds: holds}
}

// Register expects r to require an authenticated session.
func (h *Handler) Register(r chi.Router) {
	r.Get("/wallet", h.wallet)
	r.Get("/wallet/transactions", h.transactions)
}

type walletResponse struct {
	Balance       int32 `json:"balance"`
	EarningOnHold bool  `json:"earning_on_hold"`
	HeldPoints    int64 `json:"held_points"`
	// RejectedPoints were reviewed and not added; shown for a few days.
	RejectedPoints int64 `json:"rejected_points"`
}

func (h *Handler) wallet(w http.ResponseWriter, r *http.Request) {
	user, _ := authhandler.UserFromContext(r.Context())
	balance, err := h.service.Balance(r.Context(), user.ID)
	if err != nil {
		httpjson.WriteError(w, http.StatusInternalServerError, "internal_error")
		return
	}
	// Read after the balance, so a restore or approval in between never shows points as both
	// held and in the balance.
	hold, err := h.holds.Hold(r.Context(), user.ID)
	if err != nil {
		httpjson.WriteError(w, http.StatusInternalServerError, "internal_error")
		return
	}
	httpjson.Write(w, http.StatusOK, walletResponse{
		Balance: balance, EarningOnHold: hold.Active, HeldPoints: hold.Points, RejectedPoints: hold.Rejected,
	})
}

type transactionResponse struct {
	ID           string    `json:"id"`
	Kind         Kind      `json:"kind"`
	Reason       Reason    `json:"reason"`
	Status       string    `json:"status"`
	Amount       int32     `json:"amount"`
	BalanceAfter int32     `json:"balance_after"`
	Day          *string   `json:"day"`
	CreatedAt    time.Time `json:"created_at"`
}

type transactionsResponse struct {
	Transactions []transactionResponse `json:"transactions"`
	NextCursor   *string               `json:"next_cursor"`
}

func (h *Handler) transactions(w http.ResponseWriter, r *http.Request) {
	before, limit, ok := parsePage(r.URL.Query())
	if !ok {
		httpjson.WriteError(w, http.StatusBadRequest, "invalid_request")
		return
	}
	user, _ := authhandler.UserFromContext(r.Context())
	page, next, err := h.service.Transactions(r.Context(), user.ID, before, limit)
	if err != nil {
		httpjson.WriteError(w, http.StatusInternalServerError, "internal_error")
		return
	}
	response := transactionsResponse{Transactions: make([]transactionResponse, len(page))}
	for i, transaction := range page {
		response.Transactions[i] = toTransactionResponse(transaction)
	}
	if next != 0 {
		cursor := strconv.FormatInt(next, 10)
		response.NextCursor = &cursor
	}
	httpjson.Write(w, http.StatusOK, response)
}

// parsePage reads the optional cursor and limit. before is 0 without a cursor.
func parsePage(query url.Values) (before int64, limit int, ok bool) {
	limit = defaultPageSize
	if query.Has("limit") {
		value, err := strconv.Atoi(query.Get("limit"))
		if err != nil || value < 1 || value > maxPageSize {
			return 0, 0, false
		}
		limit = value
	}
	if query.Has("cursor") {
		value, err := strconv.ParseInt(query.Get("cursor"), 10, 64)
		if err != nil || value < 1 {
			return 0, 0, false
		}
		before = value
	}
	return before, limit, true
}

// toTransactionResponse leaves out the raw reference, which can name internal
// records such as a support case. A daily award's reference is its earning day.
func toTransactionResponse(transaction Transaction) transactionResponse {
	response := transactionResponse{
		ID:     strconv.FormatInt(transaction.ID, 10),
		Kind:   transaction.Kind,
		Reason: transaction.Reason,
		// An entry is only written once its change is final.
		Status:       "completed",
		Amount:       transaction.Amount,
		BalanceAfter: transaction.BalanceAfter,
		CreatedAt:    transaction.CreatedAt.UTC(),
	}
	if transaction.Reason == ReasonDailyAward {
		response.Day = &transaction.Reference
	}
	return response
}
