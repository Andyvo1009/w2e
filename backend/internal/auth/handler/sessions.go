package handler

import (
	"context"
	"errors"
	"log"
	"net/http"
	"strings"

	"github.com/Andyvo1009/w2e/backend/internal/auth/service"
	"github.com/Andyvo1009/w2e/backend/internal/httpjson"
)

type googleRequest struct {
	IDToken string `json:"id_token"`
}

func (h *Handler) signIn(w http.ResponseWriter, r *http.Request) {
	var request googleRequest
	if !httpjson.Read(w, r, &request) || request.IDToken == "" {
		httpjson.WriteError(w, http.StatusBadRequest, "invalid_request")
		return
	}
	session, err := h.auth.SignIn(r.Context(), request.IDToken)
	h.writeSession(w, session, err)
}

func (h *Handler) signInWithApple(w http.ResponseWriter, r *http.Request) {
	credential, ok := readAppleCredential(w, r)
	if !ok {
		httpjson.WriteError(w, http.StatusBadRequest, "invalid_request")
		return
	}
	session, err := h.apple.SignIn(r.Context(), credential)
	h.writeSession(w, session, err)
}

func readAppleCredential(w http.ResponseWriter, r *http.Request) (service.AppleCredential, bool) {
	var request struct {
		IdentityToken     string `json:"identity_token"`
		AuthorizationCode string `json:"authorization_code"`
		Nonce             string `json:"nonce"`
		FullName          string `json:"full_name"`
	}
	ok := httpjson.Read(w, r, &request) && request.IdentityToken != "" && request.AuthorizationCode != "" && request.Nonce != ""
	return service.AppleCredential(request), ok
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

// RequireRole allows only sessions with the role and must run after RequireAuth,
// which reads the role from the database on every request. A revoked role
// therefore applies from the next request, even with an unexpired token.
func (h *Handler) RequireRole(role service.Role) func(http.Handler) http.Handler {
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			session, ok := r.Context().Value(sessionContextKey{}).(service.SessionRecord)
			if !ok {
				httpjson.WriteError(w, http.StatusUnauthorized, "invalid_session")
				return
			}
			if session.Role != role {
				httpjson.WriteError(w, http.StatusForbidden, "forbidden")
				return
			}
			next.ServeHTTP(w, r)
		})
	}
}

// sessionFrom returns the session of a request that passed RequireAuth.
func sessionFrom(r *http.Request) service.SessionRecord {
	return r.Context().Value(sessionContextKey{}).(service.SessionRecord)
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
	case errors.Is(err, service.ErrAppleUnavailable):
		log.Printf("sign in with Apple: %v", err)
		httpjson.WriteError(w, http.StatusServiceUnavailable, "apple_unavailable")
	case err != nil:
		httpjson.WriteError(w, http.StatusInternalServerError, "internal_error")
	default:
		httpjson.Write(w, http.StatusOK, session)
	}
}
