package handler

import (
	"github.com/Andyvo1009/w2e/backend/internal/auth/service"
	"github.com/go-chi/chi/v5"
)

type Handler struct {
	auth   *service.Service
	email  *service.EmailSignIn
	google bool
	// Nil when Apple sign-in is not configured.
	apple *service.AppleSignIn
}

type sessionContextKey struct{}

func New(auth *service.Service, google bool, email *service.EmailSignIn, apple *service.AppleSignIn) *Handler {
	return &Handler{auth: auth, google: google, email: email, apple: apple}
}

func (h *Handler) Register(r chi.Router) {
	r.Route("/auth", func(r chi.Router) {
		if h.google {
			r.Post("/google", h.signIn)
		}
		if h.apple != nil {
			r.Post("/apple", h.signInWithApple)
		}
		if h.email != nil {
			r.Post("/email/code", h.requestEmailCode)
			r.Post("/email/verify", h.verifyEmailCode)
			r.Post("/email/password/code", h.requestPasswordCode)
			r.Post("/email/password/reset", h.setPassword)
		}
		r.Post("/email/password", h.signInWithPassword)
		r.Post("/refresh", h.refresh)
		r.Post("/logout", h.logout)
	})
	r.With(h.RequireAuth).Get("/me", h.me)
	r.With(h.RequireAuth).Put("/me", h.updateProfile)
	r.With(h.RequireAuth).Delete("/me", h.deleteAccount)
	r.With(h.RequireAuth).Post("/me/onboarding", h.completeOnboarding)
	r.With(h.RequireAuth).Get("/me/sign-in-methods", h.signInMethods)
	r.With(h.RequireAuth).Get("/me/health-consent", h.healthConsent)
	r.With(h.RequireAuth).Put("/me/health-consent", h.updateHealthConsent)
}
