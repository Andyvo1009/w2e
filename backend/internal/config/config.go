package config

import (
	"errors"
	"net"
	"net/mail"
	"os"
)

type SystemConfig struct {
	Port        string
	DatabaseURL string
	// SupportEmail is shown on the public privacy and terms pages; empty leaves it out.
	SupportEmail string
	// AdminWebDir holds the built operator dashboard.
	AdminWebDir string
}
type AuthConfig struct {
	GoogleClientID string
	JWTSecret      string
	SMTPAddress    string
	SMTPFrom       string
	SMTPUsername   string
	SMTPPassword   string
	Apple          AppleConfig
}

// AppleConfig is checked when Apple sign-in is set up. A problem there leaves only Apple off.
type AppleConfig struct {
	ClientID   string
	TeamID     string
	KeyID      string
	PrivateKey string
	TokenKey   string
}

func LoadAuthConfig() (AuthConfig, error) {
	cfg := AuthConfig{
		GoogleClientID: os.Getenv("GOOGLE_CLIENT_ID"),
		JWTSecret:      os.Getenv("JWT_SECRET"),
		SMTPAddress:    os.Getenv("SMTP_ADDR"),
		SMTPFrom:       os.Getenv("SMTP_FROM"),
		SMTPUsername:   os.Getenv("SMTP_USERNAME"),
		SMTPPassword:   os.Getenv("SMTP_PASSWORD"),
		Apple: AppleConfig{
			ClientID:   os.Getenv("APPLE_CLIENT_ID"),
			TeamID:     os.Getenv("APPLE_TEAM_ID"),
			KeyID:      os.Getenv("APPLE_KEY_ID"),
			PrivateKey: os.Getenv("APPLE_PRIVATE_KEY"),
			TokenKey:   os.Getenv("APPLE_TOKEN_KEY"),
		},
	}
	if cfg.GoogleClientID == "" && cfg.SMTPAddress == "" && cfg.SMTPFrom == "" && cfg.SMTPUsername == "" && cfg.SMTPPassword == "" && cfg.JWTSecret == "" {
		return AuthConfig{}, nil
	}
	if len(cfg.JWTSecret) < 32 {
		return AuthConfig{}, errors.New("auth requires a JWT_SECRET of at least 32 bytes")
	}
	if cfg.SMTPAddress != "" || cfg.SMTPFrom != "" || cfg.SMTPUsername != "" || cfg.SMTPPassword != "" {
		host, port, err := net.SplitHostPort(cfg.SMTPAddress)
		from, fromErr := mail.ParseAddress(cfg.SMTPFrom)
		if err != nil || host == "" || port == "" || fromErr != nil || from.Address != cfg.SMTPFrom || (cfg.SMTPUsername == "") != (cfg.SMTPPassword == "") {
			return AuthConfig{}, errors.New("email auth requires SMTP_ADDR, SMTP_FROM and matching optional SMTP credentials")
		}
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

	supportEmail := os.Getenv("SUPPORT_EMAIL")
	if supportEmail != "" {
		address, err := mail.ParseAddress(supportEmail)
		if err != nil || address.Address != supportEmail {
			return SystemConfig{}, errors.New("SUPPORT_EMAIL must be a plain email address")
		}
	}

	adminWebDir := os.Getenv("ADMIN_WEB_DIR")
	if adminWebDir == "" {
		adminWebDir = "../admin-web/dist"
	}

	return SystemConfig{Port: port, DatabaseURL: databaseURL, SupportEmail: supportEmail, AdminWebDir: adminWebDir}, nil
}
