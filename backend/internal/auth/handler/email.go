package handler

import (
	"context"
	"errors"
	"net/http"

	"github.com/Andyvo1009/w2e/backend/internal/auth/service"
	"github.com/Andyvo1009/w2e/backend/internal/httpjson"
)

type emailCodeRequest struct {
	Email string `json:"email"`
	Code  string `json:"code,omitempty"`
}

func (h *Handler) requestEmailCode(w http.ResponseWriter, r *http.Request) {
	sendEmailCode(w, r, h.email.RequestCode)
}

func (h *Handler) requestPasswordCode(w http.ResponseWriter, r *http.Request) {
	sendEmailCode(w, r, h.email.RequestPasswordCode)
}

func sendEmailCode(w http.ResponseWriter, r *http.Request, send func(context.Context, string) error) {
	var request emailCodeRequest
	if !httpjson.Read(w, r, &request) {
		httpjson.WriteError(w, http.StatusBadRequest, "invalid_request")
		return
	}
	switch err := send(r.Context(), request.Email); {
	case errors.Is(err, service.ErrInvalidEmail):
		httpjson.WriteError(w, http.StatusBadRequest, "invalid_email")
	case errors.Is(err, service.ErrEmailLimited):
		w.Header().Set("Retry-After", "60")
		httpjson.WriteError(w, http.StatusTooManyRequests, "retry_later")
	case err != nil:
		httpjson.WriteError(w, http.StatusServiceUnavailable, "email_unavailable")
	default:
		w.Header().Set("Cache-Control", "no-store")
		w.WriteHeader(http.StatusNoContent)
	}
}

func (h *Handler) signInWithPassword(w http.ResponseWriter, r *http.Request) {
	var request struct {
		Email    string `json:"email"`
		Password string `json:"password"`
	}
	if !httpjson.Read(w, r, &request) {
		httpjson.WriteError(w, http.StatusBadRequest, "invalid_request")
		return
	}
	session, err := h.auth.SignInWithPassword(r.Context(), request.Email, request.Password)
	switch {
	case errors.Is(err, service.ErrInvalidCredentials):
		httpjson.WriteError(w, http.StatusUnauthorized, "invalid_credentials")
	case errors.Is(err, service.ErrPasswordLimited):
		w.Header().Set("Retry-After", "900")
		httpjson.WriteError(w, http.StatusTooManyRequests, "retry_later")
	case errors.Is(err, service.ErrPasswordBusy):
		httpjson.WriteError(w, http.StatusServiceUnavailable, "password_unavailable")
	default:
		h.writeSession(w, session, err)
	}
}

type emailPasswordRequest struct {
	Email    string `json:"email"`
	Code     string `json:"code"`
	Password string `json:"password"`
}

func (h *Handler) setPassword(w http.ResponseWriter, r *http.Request) {
	var request emailPasswordRequest
	if !httpjson.Read(w, r, &request) {
		httpjson.WriteError(w, http.StatusBadRequest, "invalid_request")
		return
	}
	switch err := h.email.SetPassword(r.Context(), request.Email, request.Code, request.Password); {
	case errors.Is(err, service.ErrInvalidCode):
		httpjson.WriteError(w, http.StatusUnauthorized, "invalid_code")
	case errors.Is(err, service.ErrInvalidPassword):
		httpjson.WriteError(w, http.StatusBadRequest, "invalid_password")
	case errors.Is(err, service.ErrPasswordBusy):
		httpjson.WriteError(w, http.StatusServiceUnavailable, "password_unavailable")
	case err != nil:
		httpjson.WriteError(w, http.StatusInternalServerError, "internal_error")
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
	if errors.Is(err, service.ErrInvalidEmail) || errors.Is(err, service.ErrInvalidCode) {
		httpjson.WriteError(w, http.StatusUnauthorized, "invalid_code")
		return
	}
	h.writeSession(w, session, err)
}
