package admin

import (
	"embed"
	"errors"
	"fmt"
	"io/fs"
	"net/http"

	"github.com/go-chi/chi/v5"
)

// backend/admin-web builds into dist. Git keeps only dist/.gitkeep, so the API also
// builds without the dashboard.
//
//go:embed all:dist
var distFiles embed.FS

func builtApp() (fs.FS, error) {
	app, err := fs.Sub(distFiles, "dist")
	if err != nil {
		return nil, fmt.Errorf("open the built admin app: %w", err)
	}
	return app, nil
}

const contentPolicy = "default-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'"

const appPolicy = contentPolicy + "; script-src 'self'; style-src 'self'; connect-src 'self'; img-src 'self' data:"

// googlePolicy adds the sources that Google documents for its sign-in button, which
// also needs inline styles to lay itself out. Only the sign-in page, which shows no
// data, gets it.
const googlePolicy = contentPolicy + "; script-src 'self' https://accounts.google.com/gsi/client" +
	"; style-src 'self' 'unsafe-inline' https://accounts.google.com/gsi/style" +
	"; connect-src 'self' https://accounts.google.com/gsi/; frame-src https://accounts.google.com/gsi/; img-src 'self' data:"

// Register mounts the dashboard under /admin. Its pages hold no data, so they need no
// session; the app asks the operator endpoints for everything it shows.
func (h *Handler) Register(r chi.Router) {
	r.Route("/admin", func(r chi.Router) {
		r.Use(secureHeaders)
		if h.googleClientID != "" {
			r.Post("/login/google", h.loginWithGoogle)
		}
		r.Get("/assets/{name}", h.asset)
		r.Get("/login", h.loginPage)
		// The app picks the page from the address, so a link or a reload opens it.
		r.Get("/", h.page)
		r.Get("/*", h.page)
	})
}

func (h *Handler) loginPage(w http.ResponseWriter, r *http.Request) {
	if h.googleClientID != "" {
		w.Header().Set("Content-Security-Policy", googlePolicy)
	} else {
		w.Header().Set("Content-Security-Policy", appPolicy)
	}
	h.serveIndex(w, r)
}

func (h *Handler) page(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Content-Security-Policy", appPolicy)
	h.serveIndex(w, r)
}

func (h *Handler) serveIndex(w http.ResponseWriter, r *http.Request) {
	index, err := fs.ReadFile(h.app, "index.html")
	if errors.Is(err, fs.ErrNotExist) {
		w.Header().Set("Content-Type", "text/plain; charset=utf-8")
		w.WriteHeader(http.StatusServiceUnavailable)
		_, _ = w.Write([]byte("Trang vận hành chưa được dựng. Chạy \"make admin-web\" rồi khởi động lại API.\n"))
		return
	}
	if err != nil {
		internalError(w, r, err)
		return
	}
	w.Header().Set("Content-Type", "text/html; charset=utf-8")
	_, _ = w.Write(index)
}

// asset serves a file whose name changes with its content, so browsers can keep it.
func (h *Handler) asset(w http.ResponseWriter, r *http.Request) {
	name := "assets/" + chi.URLParam(r, "name")
	if info, err := fs.Stat(h.app, name); err != nil || info.IsDir() {
		http.NotFound(w, r)
		return
	}
	w.Header().Set("Cache-Control", "public, max-age=31536000, immutable")
	http.ServeFileFS(w, r, h.app, name)
}

// secureHeaders applies to the pages and the operator endpoints. Nothing is stored
// unless a handler says so.
func secureHeaders(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		header := w.Header()
		header.Set("Cache-Control", "no-store")
		header.Set("Content-Security-Policy", contentPolicy)
		header.Set("Referrer-Policy", "strict-origin-when-cross-origin")
		header.Set("X-Content-Type-Options", "nosniff")
		next.ServeHTTP(w, r)
	})
}
