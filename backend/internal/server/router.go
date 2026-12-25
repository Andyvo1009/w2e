package server

import (
	"net/http"
	"time"

	"github.com/Andyvo1009/w2e/backend/internal/activity"
	"github.com/Andyvo1009/w2e/backend/internal/admin"
	"github.com/Andyvo1009/w2e/backend/internal/analytics"
	authhandler "github.com/Andyvo1009/w2e/backend/internal/auth/handler"
	"github.com/Andyvo1009/w2e/backend/internal/challenge"
	"github.com/Andyvo1009/w2e/backend/internal/legal"
	"github.com/Andyvo1009/w2e/backend/internal/ratelimit"
	"github.com/Andyvo1009/w2e/backend/internal/recording"
	"github.com/Andyvo1009/w2e/backend/internal/voucher"
	"github.com/Andyvo1009/w2e/backend/internal/wallet"
	"github.com/go-chi/chi/v5"
	"github.com/go-chi/chi/v5/middleware"
)

func NewRouter(legalHandler *legal.Handler, authHandler *authhandler.Handler, activityHandler *activity.Handler, walletHandler *wallet.Handler, voucherHandler *voucher.Handler, adminHandler *admin.Handler, analyticsService *analytics.Service, recordingHandler *recording.Handler, challengeHandler *challenge.Handler) http.Handler {
	r := chi.NewRouter()

	r.Use(middleware.RequestID)
	r.Use(middleware.Logger)
	r.Use(middleware.Recoverer)

	r.Get("/health", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		w.Write([]byte(`{"status":"ok"}`))
	})
	legalHandler.Register(r)
	if authHandler != nil {
		r.Route("/api/v1", func(r chi.Router) {
			authHandler.Register(r)
			adminHandler.RegisterAPI(r, authHandler, activityHandler.RegisterAdmin)
			authHandler.RegisterLinking(r.With(authHandler.RequireAuth, ratelimit.PerUser(10, time.Minute)))
			// Signed-in app requests mark the account active for retention reporting.
			authenticated := r.With(authHandler.RequireAuth, analyticsService.RecordActivity)
			activityHandler.Register(authenticated)
			walletHandler.Register(authenticated)
			voucherHandler.Register(authenticated)
			recordingHandler.Register(authenticated)
			challengeHandler.Register(authenticated)
		})
		adminHandler.Register(r)
	}

	return r
}
