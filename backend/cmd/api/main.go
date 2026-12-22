package main

import (
	"context"
	"fmt"
	"log"
	"net/http"
	"os"
	"os/signal"
	"syscall"
	"time"

	"github.com/Andyvo1009/w2e/backend/internal/activity"
	"github.com/Andyvo1009/w2e/backend/internal/auth"
	"github.com/Andyvo1009/w2e/backend/internal/config"
	"github.com/Andyvo1009/w2e/backend/internal/database"
	"github.com/Andyvo1009/w2e/backend/internal/server"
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

	activityService, err := activity.NewService(activity.NewPostgresRepo(db))
	if err != nil {
		return fmt.Errorf("set up activity: %w", err)
	}

	var authHandler *auth.Handler
	if authConfig.JWTSecret != "" {
		service := auth.NewService(auth.NewPostgresRepo(db), authConfig.JWTSecret, authConfig.GoogleClientID)
		var email *auth.EmailSignIn
		if authConfig.SMTPAddress != "" {
			sender := auth.SMTPSender{
				Address: authConfig.SMTPAddress, From: authConfig.SMTPFrom,
				Username: authConfig.SMTPUsername, Password: authConfig.SMTPPassword,
			}
			email = auth.NewEmailSignIn(service, sender, authConfig.JWTSecret)
		}
		authHandler = auth.NewHandler(service, authConfig.GoogleClientID != "", email)
	}

	srv := &http.Server{
		Addr:              ":" + cfg.Port,
		Handler:           server.NewRouter(authHandler, activity.NewHandler(activityService)),
		ReadHeaderTimeout: 5 * time.Second,
		ReadTimeout:       15 * time.Second,
		WriteTimeout:      30 * time.Second,
		IdleTimeout:       60 * time.Second,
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
