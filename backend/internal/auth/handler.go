package auth

import (
	"context"
	"errors"
	"net/http"
	"strings"

	"github.com/Andyvo1009/w2e/backend/internal/httpjson"
	"github.com/go-chi/chi/v5"
)

type Handler struct {
	service *Service
	email   *EmailSignIn
	google  bool
}

type userContextKey struct{}

func NewHandler(service *Service, google bool, email *EmailSignIn) *Handler {
	return &Handler{service: service, google: google, email: email}
}

func (h *Handler) Register(r chi.Router) {
	r.Route("/auth", func(r chi.Router) {
		if h.google {
			r.Post("/google", h.signIn)
		}
		if h.email != nil {
			r.Post("/email/code", h.requestEmailCode)
			r.Post("/email/verify", h.verifyEmailCode)
		}
		r.Post("/refresh", h.refresh)
		r.Post("/logout", h.logout)
	})
	r.With(h.RequireAuth).Get("/me", h.me)
	r.With(h.RequireAuth).Put("/me", h.updateProfile)
}

type emailCodeRequest struct {
	Email string `json:"email"`
	Code  string `json:"code,omitempty"`
}

func (h *Handler) requestEmailCode(w http.ResponseWriter, r *http.Request) {
	var request emailCodeRequest
	if !httpjson.Read(w, r, &request) {
		httpjson.WriteError(w, http.StatusBadRequest, "invalid_request")
		return
	}
	switch err := h.email.RequestCode(r.Context(), request.Email); {
	case errors.Is(err, ErrInvalidEmail):
		httpjson.WriteError(w, http.StatusBadRequest, "invalid_email")
	case errors.Is(err, ErrEmailLimited):
		w.Header().Set("Retry-After", "60")
		httpjson.WriteError(w, http.StatusTooManyRequests, "retry_later")
	case err != nil:
		httpjson.WriteError(w, http.StatusServiceUnavailable, "email_unavailable")
	default:
		w.Header().Set("Cache-Control", "no-store")
		w.WriteHeader(http.StatusNoContent)
	}
}

func (h *Handler) verifyEmailCode(w http.ResponseWriter, r *http.Request) {
	var request emailCodeRequest
	if !httpjson.Read(w, r, &request) {
		httpjson.WriteError(w, http.StatusBadRequest, "invalid_request")
		return
	}
	session, err := h.email.Verify(r.Context(), request.Email, request.Code)
	if errors.Is(err, ErrInvalidEmail) || errors.Is(err, ErrInvalidCode) {
		httpjson.WriteError(w, http.StatusUnauthorized, "invalid_code")
		return
	}
	h.writeSession(w, session, err)
}

func (h *Handler) signIn(w http.ResponseWriter, r *http.Request) {
	var request struct {
		IDToken string `json:"id_token"`
	}
	if !httpjson.Read(w, r, &request) || request.IDToken == "" {
		httpjson.WriteError(w, http.StatusBadRequest, "invalid_request")
		return
	}
	session, err := h.service.SignIn(r.Context(), request.IDToken)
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
	session, err := h.service.Refresh(r.Context(), request.RefreshToken)
	h.writeSession(w, session, err)
}

func (h *Handler) logout(w http.ResponseWriter, r *http.Request) {
	var request refreshRequest
	if !httpjson.Read(w, r, &request) || request.RefreshToken == "" {
		httpjson.WriteError(w, http.StatusBadRequest, "invalid_request")
		return
	}
	if err := h.service.Logout(r.Context(), request.RefreshToken); err != nil {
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
		user, err := h.service.Authenticate(r.Context(), token)
		if errors.Is(err, ErrInvalidSession) {
			httpjson.WriteError(w, http.StatusUnauthorized, "invalid_session")
			return
		}
		if err != nil {
			httpjson.WriteError(w, http.StatusInternalServerError, "internal_error")
			return
		}
		next.ServeHTTP(w, r.WithContext(context.WithValue(r.Context(), userContextKey{}, user)))
	})
}

func UserFromContext(ctx context.Context) (User, bool) {
	user, ok := ctx.Value(userContextKey{}).(User)
	return user, ok
}

func (h *Handler) me(w http.ResponseWriter, r *http.Request) {
	user, _ := UserFromContext(r.Context())
	httpjson.Write(w, http.StatusOK, user)
}

func (h *Handler) updateProfile(w http.ResponseWriter, r *http.Request) {
	var request struct {
		FullName      *string `json:"full_name"`
		DailyStepGoal *int32  `json:"daily_step_goal"`
	}
	if !httpjson.Read(w, r, &request) || request.FullName == nil {
		httpjson.WriteError(w, http.StatusBadRequest, "invalid_request")
		return
	}
	user, _ := UserFromContext(r.Context())
	saved, err := h.service.UpdateProfile(r.Context(), user.ID, *request.FullName, request.DailyStepGoal)
	switch {
	case errors.Is(err, ErrInvalidProfile):
		httpjson.WriteError(w, http.StatusBadRequest, "invalid_profile")
	case errors.Is(err, ErrInvalidSession):
		httpjson.WriteError(w, http.StatusUnauthorized, "invalid_session")
	case err != nil:
		httpjson.WriteError(w, http.StatusInternalServerError, "internal_error")
	default:
		httpjson.Write(w, http.StatusOK, saved)
	}
}

func (h *Handler) writeSession(w http.ResponseWriter, session Session, err error) {
	switch {
	case errors.Is(err, ErrInvalidIdentity):
		httpjson.WriteError(w, http.StatusUnauthorized, "invalid_identity")
	case errors.Is(err, ErrInvalidSession):
		httpjson.WriteError(w, http.StatusUnauthorized, "invalid_session")
	case err != nil:
		httpjson.WriteError(w, http.StatusInternalServerError, "internal_error")
	default:
		httpjson.Write(w, http.StatusOK, session)
	}
}
