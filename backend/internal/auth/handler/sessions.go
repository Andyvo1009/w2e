package handler

import (
	"context"
	"errors"
	"net/http"
	"strings"

	"github.com/Andyvo1009/w2e/backend/internal/auth/service"
	"github.com/Andyvo1009/w2e/backend/internal/httpjson"
)

func (h *Handler) signIn(w http.ResponseWriter, r *http.Request) {
	var request struct {
		IDToken string `json:"id_token"`
	}
	if !httpjson.Read(w, r, &request) || request.IDToken == "" {
		httpjson.WriteError(w, http.StatusBadRequest, "invalid_request")
		return
	}
	session, err := h.auth.SignIn(r.Context(), request.IDToken)
	h.writeSession(w, session, err)
}

type refreshRequest struct {
	RefreshToken string `json:"refresh_token"`
}

func (h *Handler) refresh(w http.ResponseWriter, r *http.Request) {
	var request refreshRequest
	if !httpjson.Read(w, r, &request) || request.RefreshToken == "" {
		httpjson.WriteError(w, http.StatusBadRequest, "invalid_request")
		return
	}
	session, err := h.auth.Refresh(r.Context(), request.RefreshToken)
	h.writeSession(w, session, err)
}

func (h *Handler) logout(w http.ResponseWriter, r *http.Request) {
	var request refreshRequest
	if !httpjson.Read(w, r, &request) || request.RefreshToken == "" {
		httpjson.WriteError(w, http.StatusBadRequest, "invalid_request")
		return
	}
	if err := h.auth.Logout(r.Context(), request.RefreshToken); err != nil {
		httpjson.WriteError(w, http.StatusInternalServerError, "internal_error")
		return
	}
	w.Header().Set("Cache-Control", "no-store")
	w.WriteHeader(http.StatusNoContent)
}

func (h *Handler) RequireAuth(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		scheme, token, found := strings.Cut(r.Header.Get("Authorization"), " ")
		if !found || !strings.EqualFold(scheme, "Bearer") || token == "" {
			httpjson.WriteError(w, http.StatusUnauthorized, "invalid_session")
			return
		}
		session, err := h.auth.Authenticate(r.Context(), token)
		if errors.Is(err, service.ErrInvalidSession) {
			httpjson.WriteError(w, http.StatusUnauthorized, "invalid_session")
			return
		}
		if err != nil {
			httpjson.WriteError(w, http.StatusInternalServerError, "internal_error")
			return
		}
		next.ServeHTTP(w, r.WithContext(context.WithValue(r.Context(), sessionContextKey{}, session)))
	})
}

func UserFromContext(ctx context.Context) (service.User, bool) {
	session, ok := ctx.Value(sessionContextKey{}).(service.SessionRecord)
	return session.User, ok
}

func (h *Handler) writeSession(w http.ResponseWriter, session service.Session, err error) {
	switch {
	case errors.Is(err, service.ErrInvalidIdentity):
		httpjson.WriteError(w, http.StatusUnauthorized, "invalid_identity")
	case errors.Is(err, service.ErrInvalidSession):
		httpjson.WriteError(w, http.StatusUnauthorized, "invalid_session")
	case err != nil:
		httpjson.WriteError(w, http.StatusInternalServerError, "internal_error")
	default:
		httpjson.Write(w, http.StatusOK, session)
	}
}
