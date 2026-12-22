package wallet

import (
	"net/http"

	authhandler "github.com/Andyvo1009/w2e/backend/internal/auth/handler"
	"github.com/Andyvo1009/w2e/backend/internal/httpjson"
	"github.com/go-chi/chi/v5"
)

type Handler struct {
	service *Service
}

func NewHandler(service *Service) *Handler {
	return &Handler{service: service}
}

// Register expects r to require an authenticated session.
func (h *Handler) Register(r chi.Router) {
	r.Get("/wallet", h.wallet)
}

type walletResponse struct {
	Balance int32 `json:"balance"`
}

func (h *Handler) wallet(w http.ResponseWriter, r *http.Request) {
	user, _ := authhandler.UserFromContext(r.Context())
	balance, err := h.service.Balance(r.Context(), user.ID)
	if err != nil {
		httpjson.WriteError(w, http.StatusInternalServerError, "internal_error")
		return
	}
	httpjson.Write(w, http.StatusOK, walletResponse{Balance: balance})
}
