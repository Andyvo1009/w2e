package handler

import (
	"net/http"

	"github.com/Andyvo1009/w2e/backend/internal/auth/service"
	"github.com/Andyvo1009/w2e/backend/internal/httpjson"
	"github.com/go-chi/chi/v5"
)

// RegisterAdmin mounts operator-only routes under /admin. Every route, including
// those added by other features through register, requires an operator session.
func (h *Handler) RegisterAdmin(r chi.Router, register ...func(chi.Router)) {
	r.Route("/admin", func(r chi.Router) {
		r.Use(h.RequireAuth, h.RequireRole(service.RoleOperator))
		r.Get("/me", h.adminMe)
		for _, add := range register {
			add(r)
		}
	})
}

// adminMe confirms operator access for admin tools.
func (h *Handler) adminMe(w http.ResponseWriter, r *http.Request) {
	session := r.Context().Value(sessionContextKey{}).(service.SessionRecord)
	httpjson.Write(w, http.StatusOK, struct {
		ID    string       `json:"id"`
		Email string       `json:"email"`
		Role  service.Role `json:"role"`
	}{ID: session.User.ID, Email: session.User.Email, Role: session.Role})
}
