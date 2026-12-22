package handler

import (
	"errors"
	"net/http"

	"github.com/Andyvo1009/w2e/backend/internal/auth/service"
)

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
	saved, err := h.auth.UpdateProfile(r.Context(), user.ID, *request.FullName, request.DailyStepGoal)
	switch {
	case errors.Is(err, service.ErrInvalidProfile):
		writeError(w, http.StatusBadRequest, "invalid_profile")
	case errors.Is(err, service.ErrInvalidSession):
		writeError(w, http.StatusUnauthorized, "invalid_session")
	case err != nil:
		writeError(w, http.StatusInternalServerError, "internal_error")
	default:
		writeJSON(w, http.StatusOK, saved)
	}
}

func (h *Handler) healthConsent(w http.ResponseWriter, r *http.Request) {
	user, _ := UserFromContext(r.Context())
	consent, err := h.auth.HealthConsent(r.Context(), user.ID)
	h.writeHealthConsent(w, consent, err)
}

func (h *Handler) updateHealthConsent(w http.ResponseWriter, r *http.Request) {
	var request struct {
		Granted       *bool `json:"granted"`
		PolicyVersion *int  `json:"policy_version"`
	}
	if !readJSON(w, r, &request) || request.Granted == nil {
		writeError(w, http.StatusBadRequest, "invalid_request")
		return
	}
	user, _ := UserFromContext(r.Context())
	consent, err := h.auth.UpdateHealthConsent(r.Context(), user.ID, *request.Granted, request.PolicyVersion)
	h.writeHealthConsent(w, consent, err)
}

func (h *Handler) writeHealthConsent(w http.ResponseWriter, consent service.HealthConsent, err error) {
	switch {
	case errors.Is(err, service.ErrInvalidConsentVersion):
		writeError(w, http.StatusBadRequest, "invalid_consent_version")
	case errors.Is(err, service.ErrInvalidSession):
		writeError(w, http.StatusUnauthorized, "invalid_session")
	case err != nil:
		writeError(w, http.StatusInternalServerError, "internal_error")
	default:
		writeJSON(w, http.StatusOK, consent)
	}
}

func (h *Handler) deleteAccount(w http.ResponseWriter, r *http.Request) {
	session := r.Context().Value(sessionContextKey{}).(service.SessionRecord)
	switch err := h.auth.DeleteAccount(r.Context(), session.User.ID, session.ID); {
	case errors.Is(err, service.ErrInvalidSession):
		writeError(w, http.StatusUnauthorized, "invalid_session")
	case err != nil:
		writeError(w, http.StatusInternalServerError, "internal_error")
	default:
		w.Header().Set("Cache-Control", "no-store")
		w.WriteHeader(http.StatusNoContent)
	}
}
