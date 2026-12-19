package config

import (
	"errors"
	"os"
)

type SystemConfig struct {
	Port        string
	DatabaseURL string
}
type AuthConfig struct {
	GoogleClientID string
	JWTSecret      string
}

func LoadAuthConfig() (AuthConfig, error) {
	cfg := AuthConfig{
		GoogleClientID: os.Getenv("GOOGLE_CLIENT_ID"),
		JWTSecret:      os.Getenv("JWT_SECRET"),
	}
	if cfg.GoogleClientID == "" && cfg.JWTSecret == "" {
		return AuthConfig{}, nil
	}
	if cfg.GoogleClientID == "" || len(cfg.JWTSecret) < 32 {
		return AuthConfig{}, errors.New("auth requires GOOGLE_CLIENT_ID and a JWT_SECRET of at least 32 bytes")
	}
	return cfg, nil
}
func LoadSystemConfig() (SystemConfig, error) {
	port := os.Getenv("PORT")
	if port == "" {
		port = "8080"
	}

	databaseURL := os.Getenv("DATABASE_URL")
	if databaseURL == "" {
		return SystemConfig{}, errors.New("DATABASE_URL is required")
	}

	return SystemConfig{Port: port, DatabaseURL: databaseURL}, nil
}
