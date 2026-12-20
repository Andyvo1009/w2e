package auth

import (
	"context"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"strings"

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
	if !readJSON(w, r, &request) {
		writeError(w, http.StatusBadRequest, "invalid_request")
		return
	}
	switch err := h.email.RequestCode(r.Context(), request.Email); {
	case errors.Is(err, ErrInvalidEmail):
		writeError(w, http.StatusBadRequest, "invalid_email")
	case errors.Is(err, ErrEmailLimited):
		w.Header().Set("Retry-After", "60")
		writeError(w, http.StatusTooManyRequests, "retry_later")
	case err != nil:
		writeError(w, http.StatusServiceUnavailable, "email_unavailable")
	default:
		w.Header().Set("Cache-Control", "no-store")
		w.WriteHeader(http.StatusNoContent)
	}
}

func (h *Handler) verifyEmailCode(w http.ResponseWriter, r *http.Request) {
	var request emailCodeRequest
	if !readJSON(w, r, &request) {
		writeError(w, http.StatusBadRequest, "invalid_request")
		return
	}
	session, err := h.email.Verify(r.Context(), request.Email, request.Code)
	if errors.Is(err, ErrInvalidEmail) || errors.Is(err, ErrInvalidCode) {
		writeError(w, http.StatusUnauthorized, "invalid_code")
		return
	}
	h.writeSession(w, session, err)
}

func (h *Handler) signIn(w http.ResponseWriter, r *http.Request) {
	var request struct {
		IDToken string `json:"id_token"`
	}
	if !readJSON(w, r, &request) || request.IDToken == "" {
		writeError(w, http.StatusBadRequest, "invalid_request")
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
	if !readJSON(w, r, &request) || request.RefreshToken == "" {
		writeError(w, http.StatusBadRequest, "invalid_request")
		return
	}
	session, err := h.service.Refresh(r.Context(), request.RefreshToken)
	h.writeSession(w, session, err)
}

func (h *Handler) logout(w http.ResponseWriter, r *http.Request) {
	var request refreshRequest
	if !readJSON(w, r, &request) || request.RefreshToken == "" {
		writeError(w, http.StatusBadRequest, "invalid_request")
		return
	}
	if err := h.service.Logout(r.Context(), request.RefreshToken); err != nil {
		writeError(w, http.StatusInternalServerError, "internal_error")
		return
	}
	w.Header().Set("Cache-Control", "no-store")
	w.WriteHeader(http.StatusNoContent)
}

func (h *Handler) RequireAuth(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		scheme, token, found := strings.Cut(r.Header.Get("Authorization"), " ")
		if !found || !strings.EqualFold(scheme, "Bearer") || token == "" {
			writeError(w, http.StatusUnauthorized, "invalid_session")
			return
		}
		user, err := h.service.Authenticate(r.Context(), token)
		if errors.Is(err, ErrInvalidSession) {
			writeError(w, http.StatusUnauthorized, "invalid_session")
			return
		}
		if err != nil {
			writeError(w, http.StatusInternalServerError, "internal_error")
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
	writeJSON(w, http.StatusOK, user)
}

func (h *Handler) updateProfile(w http.ResponseWriter, r *http.Request) {
	var request struct {
		FullName      *string `json:"full_name"`
		DailyStepGoal *int32  `json:"daily_step_goal"`
	}
	if !readJSON(w, r, &request) || request.FullName == nil {
		writeError(w, http.StatusBadRequest, "invalid_request")
		return
	}
	user, _ := UserFromContext(r.Context())
	saved, err := h.service.UpdateProfile(r.Context(), user.ID, *request.FullName, request.DailyStepGoal)
	switch {
	case errors.Is(err, ErrInvalidProfile):
		writeError(w, http.StatusBadRequest, "invalid_profile")
	case errors.Is(err, ErrInvalidSession):
		writeError(w, http.StatusUnauthorized, "invalid_session")
	case err != nil:
		writeError(w, http.StatusInternalServerError, "internal_error")
	default:
		writeJSON(w, http.StatusOK, saved)
	}
}

func (h *Handler) writeSession(w http.ResponseWriter, session Session, err error) {
	switch {
	case errors.Is(err, ErrInvalidIdentity):
		writeError(w, http.StatusUnauthorized, "invalid_identity")
	case errors.Is(err, ErrInvalidSession):
		writeError(w, http.StatusUnauthorized, "invalid_session")
	case err != nil:
		writeError(w, http.StatusInternalServerError, "internal_error")
	default:
		writeJSON(w, http.StatusOK, session)
	}
}

func readJSON(w http.ResponseWriter, r *http.Request, target any) bool {
	input := http.MaxBytesReader(w, r.Body, 16<<10)
	decoder := json.NewDecoder(input)
	decoder.DisallowUnknownFields()
	return decoder.Decode(target) == nil && errors.Is(decoder.Decode(new(any)), io.EOF)
}

func writeError(w http.ResponseWriter, status int, code string) {
	writeJSON(w, status, struct {
		Code string `json:"code"`
	}{Code: code})
}

func writeJSON(w http.ResponseWriter, status int, value any) {
	w.Header().Set("Content-Type", "application/json")
	w.Header().Set("Cache-Control", "no-store")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(value)
}
