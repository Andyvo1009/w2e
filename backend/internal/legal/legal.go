// Package legal serves the public privacy policy and terms of use.
package legal

import (
	"bytes"
	"embed"
	"fmt"
	"html/template"
	"net/http"

	"github.com/go-chi/chi/v5"
)

//go:embed templates/*.html
var templateFiles embed.FS

// The pages hold no scripts, forms or outside resources.
const contentPolicy = "default-src 'none'; style-src 'unsafe-inline'; form-action 'none'; frame-ancestors 'none'; base-uri 'none'"

type Handler struct {
	privacy []byte
	terms   []byte
}

// NewHandler renders both pages once. An empty supportEmail leaves out the contact section.
func NewHandler(supportEmail string) (*Handler, error) {
	privacy, err := render("privacy", supportEmail)
	if err != nil {
		return nil, err
	}
	terms, err := render("terms", supportEmail)
	if err != nil {
		return nil, err
	}
	return &Handler{privacy: privacy, terms: terms}, nil
}

func render(page, supportEmail string) ([]byte, error) {
	templates, err := template.ParseFS(templateFiles, "templates/layout.html", "templates/"+page+".html")
	if err != nil {
		return nil, fmt.Errorf("parse %s page: %w", page, err)
	}
	var body bytes.Buffer
	if err := templates.ExecuteTemplate(&body, "layout.html", struct{ SupportEmail string }{supportEmail}); err != nil {
		return nil, fmt.Errorf("render %s page: %w", page, err)
	}
	return body.Bytes(), nil
}

// Register adds the pages without a session check. Link checkers often send HEAD.
func (h *Handler) Register(r chi.Router) {
	for path, body := range map[string][]byte{"/privacy": h.privacy, "/terms": h.terms} {
		r.Get(path, serve(body))
		r.Head(path, serve(body))
	}
}

func serve(body []byte) http.HandlerFunc {
	return func(w http.ResponseWriter, _ *http.Request) {
		header := w.Header()
		header.Set("Content-Type", "text/html; charset=utf-8")
		header.Set("Cache-Control", "public, max-age=3600")
		header.Set("Content-Security-Policy", contentPolicy)
		header.Set("X-Content-Type-Options", "nosniff")
		header.Set("Referrer-Policy", "no-referrer")
		_, _ = w.Write(body)
	}
}
