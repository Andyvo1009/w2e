package handler

import (
	"context"
	"errors"
	"log"
	"net/http"

	"github.com/Andyvo1009/w2e/backend/internal/auth/service"
	"github.com/Andyvo1009/w2e/backend/internal/httpjson"
	"github.com/go-chi/chi/v5"
)

// RegisterLinking mounts the routes that add a sign-in method to the signed-in account.
// The router must require a session and limit requests per user.
func (h *Handler) RegisterLinking(r chi.Router) {
	r = r.With(h.requireRecentSignIn)
	if h.google {
		r.Post("/me/sign-in-methods/google", h.linkGoogle)
	}
	if h.apple != nil {
		r.Post("/me/sign-in-methods/apple", h.linkApple)
	}
	if h.email != nil {
		r.Post("/me/sign-in-methods/email/code", h.requestLinkCode)
		r.Post("/me/sign-in-methods/email", h.linkEmail)
	}
}

func (h *Handler) requireRecentSignIn(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if err := h.auth.CheckRecentSignIn(r.Context(), sessionFrom(r)); err != nil {
			writeLinkError(w, err)
			return
		}
		next.ServeHTTP(w, r)
	})
}

type signInMethods struct {
	Linked []service.SignInMethod `json:"linked"`
	// Methods that this API offers and the account does not have.
	Available []string `json:"available"`
	// Whether the session may add a method now, without signing in again.
	RecentSignIn bool `json:"recent_sign_in"`
}

func (h *Handler) signInMethods(w http.ResponseWriter, r *http.Request) {
	methods, err := h.readSignInMethods(r.Context(), sessionFrom(r))
	if err != nil {
		writeLinkError(w, err)
		return
	}
	httpjson.Write(w, http.StatusOK, methods)
}

func (h *Handler) readSignInMethods(ctx context.Context, session service.SessionRecord) (signInMethods, error) {
	linked, err := h.auth.SignInMethods(ctx, session.User.ID)
	if err != nil {
		return signInMethods{}, err
	}
	err = h.auth.CheckRecentSignIn(ctx, session)
	if err != nil && !errors.Is(err, service.ErrSignInTooOld) {
		return signInMethods{}, err
	}
	methods := signInMethods{Linked: linked, Available: []string{}, RecentSignIn: err == nil}
	has := map[string]bool{}
	for _, method := range linked {
		has[method.Provider] = true
	}
	for _, method := range []struct {
		provider string
		enabled  bool
	}{{"google", h.google}, {"apple", h.apple != nil}, {"email", h.email != nil}} {
		if method.enabled && !has[method.provider] {
			methods.Available = append(methods.Available, method.provider)
		}
	}
	return methods, nil
}

func (h *Handler) linkGoogle(w http.ResponseWriter, r *http.Request) {
	var request googleRequest
	if !httpjson.Read(w, r, &request) || request.IDToken == "" {
		httpjson.WriteError(w, http.StatusBadRequest, "invalid_request")
		return
	}
	h.finishLink(w, r, h.auth.LinkGoogle(r.Context(), sessionFrom(r), request.IDToken))
}

func (h *Handler) linkApple(w http.ResponseWriter, r *http.Request) {
	credential, ok := readAppleCredential(w, r)
	if !ok {
		httpjson.WriteError(w, http.StatusBadRequest, "invalid_request")
		return
	}
	h.finishLink(w, r, h.apple.Link(r.Context(), sessionFrom(r), credential))
}

func (h *Handler) requestLinkCode(w http.ResponseWriter, r *http.Request) {
	sendEmailCode(w, r, h.email.RequestLinkCode)
}

func (h *Handler) linkEmail(w http.ResponseWriter, r *http.Request) {
	var request emailPasswordRequest
	if !httpjson.Read(w, r, &request) {
		httpjson.WriteError(w, http.StatusBadRequest, "invalid_request")
		return
	}
	h.finishLink(w, r, h.email.Link(r.Context(), sessionFrom(r), request.Email, request.Code, request.Password))
}

// finishLink returns the account's methods after a change.
func (h *Handler) finishLink(w http.ResponseWriter, r *http.Request, err error) {
	if err != nil {
		writeLinkError(w, err)
		return
	}
	h.signInMethods(w, r)
}

// writeLinkError uses 401 only for the session itself, because the app then refreshes it and
// repeats the request.
func writeLinkError(w http.ResponseWriter, err error) {
	switch {
	case errors.Is(err, service.ErrInvalidSession):
		httpjson.WriteError(w, http.StatusUnauthorized, "invalid_session")
	case errors.Is(err, service.ErrSignInTooOld):
		httpjson.WriteError(w, http.StatusForbidden, "recent_sign_in_required")
	case errors.Is(err, service.ErrIdentityTaken):
		httpjson.WriteError(w, http.StatusConflict, "identity_taken")
	case errors.Is(err, service.ErrMethodInUse):
		httpjson.WriteError(w, http.StatusConflict, "method_already_linked")
	case errors.Is(err, service.ErrInvalidIdentity):
		httpjson.WriteError(w, http.StatusBadRequest, "invalid_identity")
	case errors.Is(err, service.ErrInvalidCode):
		httpjson.WriteError(w, http.StatusBadRequest, "invalid_code")
	case errors.Is(err, service.ErrInvalidPassword):
		httpjson.WriteError(w, http.StatusBadRequest, "invalid_password")
	case errors.Is(err, service.ErrPasswordBusy):
		httpjson.WriteError(w, http.StatusServiceUnavailable, "password_unavailable")
	case errors.Is(err, service.ErrAppleUnavailable):
		log.Printf("link Apple sign-in: %v", err)
		httpjson.WriteError(w, http.StatusServiceUnavailable, "apple_unavailable")
	default:
		httpjson.WriteError(w, http.StatusInternalServerError, "internal_error")
	}
}
