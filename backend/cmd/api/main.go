package main

import (
	"context"
	"fmt"
	"log"
	"net/http"
	"os"
	"os/signal"
	"sync"
	"syscall"
	"time"

	"github.com/Andyvo1009/w2e/backend/internal/activity"
	"github.com/Andyvo1009/w2e/backend/internal/admin"
	"github.com/Andyvo1009/w2e/backend/internal/analytics"
	authhandler "github.com/Andyvo1009/w2e/backend/internal/auth/handler"
	authrepo "github.com/Andyvo1009/w2e/backend/internal/auth/repository"
	authservice "github.com/Andyvo1009/w2e/backend/internal/auth/service"
	"github.com/Andyvo1009/w2e/backend/internal/challenge"
	"github.com/Andyvo1009/w2e/backend/internal/config"
	"github.com/Andyvo1009/w2e/backend/internal/database"
	"github.com/Andyvo1009/w2e/backend/internal/earning"
	"github.com/Andyvo1009/w2e/backend/internal/legal"
	"github.com/Andyvo1009/w2e/backend/internal/recording"
	"github.com/Andyvo1009/w2e/backend/internal/server"
	"github.com/Andyvo1009/w2e/backend/internal/voucher"
	"github.com/Andyvo1009/w2e/backend/internal/wallet"
)

func main() {
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()
	if err := run(ctx); err != nil {
		log.Fatal(err)
	}
}

func run(ctx context.Context) error {
	cfg, err := config.LoadSystemConfig()
	if err != nil {
		return err
	}
	authConfig, err := config.LoadAuthConfig()
	if err != nil {
		return err
	}

	connectCtx, cancel := context.WithTimeout(ctx, 5*time.Second)
	db, err := database.NewPool(connectCtx, cfg.DatabaseURL)
	cancel()
	if err != nil {
		return fmt.Errorf("connect to PostgreSQL: %w", err)
	}
	defer db.Close()

	var authHandler *authhandler.Handler
	var apple *authservice.AppleSignIn
	var earningService *earning.Service
	var activityHandler *activity.Handler
	var walletHandler *wallet.Handler
	var voucherHandler *voucher.Handler
	var adminHandler *admin.Handler
	var analyticsService *analytics.Service
	var recordingService *recording.Service
	var recordingHandler *recording.Handler
	var challengeHandler *challenge.Handler
	if authConfig.JWTSecret != "" {
		verifier := authservice.NewGoogleVerifier(authConfig.GoogleClientID)
		auth := authservice.New(authrepo.New(db), authConfig.JWTSecret, verifier)
		var email *authservice.EmailSignIn
		if authConfig.SMTPAddress != "" {
			sender := authservice.SMTPSender{
				Address: authConfig.SMTPAddress, From: authConfig.SMTPFrom,
				Username: authConfig.SMTPUsername, Password: authConfig.SMTPPassword,
			}
			email = authservice.NewEmailSignIn(auth, sender, authConfig.JWTSecret)
		}
		apple, err = authservice.NewAppleSignIn(auth, authservice.AppleConfig{
			ClientID: authConfig.Apple.ClientID, TeamID: authConfig.Apple.TeamID, KeyID: authConfig.Apple.KeyID,
			PrivateKey: authConfig.Apple.PrivateKey, TokenKey: authConfig.Apple.TokenKey,
		})
		if err != nil {
			// The other sign-in methods keep working.
			log.Printf("Apple sign-in is off: %v", err)
		}
		authHandler = authhandler.New(auth, authConfig.GoogleClientID != "", email, apple)

		walletService := wallet.NewService(wallet.NewPostgresRepo(db))
		challengeService, err := challenge.NewService(challenge.NewPostgresRepo(db))
		if err != nil {
			return fmt.Errorf("set up challenges: %w", err)
		}
		challengeHandler = challenge.NewHandler(challengeService)
		earningService = earning.NewService(earning.NewPostgresRepo(db), walletService, challengeService)
		activityService, err := activity.NewService(activity.NewPostgresRepo(db), auth, earningService)
		if err != nil {
			return fmt.Errorf("set up activity: %w", err)
		}
		activityHandler = activity.NewHandler(activityService)
		walletHandler = wallet.NewHandler(walletService, earningService)
		voucherService := voucher.NewService(voucher.NewPostgresRepo(db), walletService)
		voucherHandler = voucher.NewHandler(voucherService)
		recordingService = recording.NewService(recording.NewPostgresRepo(db), activityService)
		recordingHandler = recording.NewHandler(recordingService)
		analyticsService, err = analytics.NewService(analytics.NewPostgresRepo(db))
		if err != nil {
			return fmt.Errorf("set up analytics: %w", err)
		}
		adminHandler = admin.NewHandler(admin.Services{
			Auth: auth, Vouchers: voucherService, Activity: activityService, Wallet: walletService, Earning: earningService, Challenges: challengeService,
			Analytics: analyticsService, Recordings: recordingService,
		}, authConfig.GoogleClientID, os.DirFS(cfg.AdminWebDir))
	}

	legalHandler, err := legal.NewHandler(cfg.SupportEmail)
	if err != nil {
		return fmt.Errorf("set up legal pages: %w", err)
	}

	srv := &http.Server{
		Addr:              ":" + cfg.Port,
		Handler:           server.NewRouter(legalHandler, authHandler, activityHandler, walletHandler, voucherHandler, adminHandler, analyticsService, recordingHandler, challengeHandler),
		ReadHeaderTimeout: 5 * time.Second,
		ReadTimeout:       15 * time.Second,
		WriteTimeout:      30 * time.Second,
		IdleTimeout:       60 * time.Second,
	}

	// Delete routes past their retention, review GPS signals and release overdue holds every hour until
	// run returns. The cancel runs before the wait, however run ends.
	var background sync.WaitGroup
	defer background.Wait()
	backgroundCtx, stopBackground := context.WithCancel(ctx)
	defer stopBackground()
	if recordingService != nil {
		background.Go(func() { recordingService.MaintainEvery(backgroundCtx, time.Hour) })
	}
	if earningService != nil {
		background.Go(func() { earningService.ReleaseEvery(backgroundCtx, time.Hour) })
	}

	if apple != nil {
		background.Go(func() { apple.RevokeEvery(backgroundCtx, time.Hour) })
	}

	serverErrors := make(chan error, 1)
	go func() {
		log.Printf("Starting HTTP server on port %s", cfg.Port)
		serverErrors <- srv.ListenAndServe()
	}()

	select {
	case err := <-serverErrors:
		return fmt.Errorf("serve HTTP: %w", err)
	case <-ctx.Done():
		shutdownCtx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
		defer cancel()
		return srv.Shutdown(shutdownCtx)
	}
}
