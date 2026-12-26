// Package admin serves the operator dashboard: a React app under /admin and the JSON
// endpoints it uses under /api/v1/admin. Business rules stay in the feature services.
package admin

import (
	"context"
	"crypto/subtle"
	"errors"
	"io/fs"
	"log"
	"net"
	"net/http"
	"time"

	"github.com/Andyvo1009/w2e/backend/internal/activity"
	"github.com/Andyvo1009/w2e/backend/internal/analytics"
	authhandler "github.com/Andyvo1009/w2e/backend/internal/auth/handler"
	"github.com/Andyvo1009/w2e/backend/internal/auth/service"
	"github.com/Andyvo1009/w2e/backend/internal/challenge"
	"github.com/Andyvo1009/w2e/backend/internal/earning"
	"github.com/Andyvo1009/w2e/backend/internal/httpjson"
	"github.com/Andyvo1009/w2e/backend/internal/recording"
	"github.com/Andyvo1009/w2e/backend/internal/voucher"
	"github.com/Andyvo1009/w2e/backend/internal/wallet"
	"github.com/go-chi/chi/v5"
)

const (
	cookieName  = "w2e_admin"
	cookiePath  = "/api/v1/admin"
	maxBodySize = 64 << 10
)

// Services are the features whose data the dashboard shows and changes.
type Services struct {
	Auth       *service.Service
	Vouchers   *voucher.Service
	Activity   *activity.Service
	Wallet     *wallet.Service
	Earning    *earning.Service
	Analytics  *analytics.Service
	Challenges *challenge.Service
	// Recordings feeds the GPS evidence on the user page; nil leaves it out.
	Recordings *recording.Service
}

type Handler struct {
	auth           *service.Service
	vouchers       *voucher.Service
	activity       *activity.Service
	wallet         *wallet.Service
	earning        *earning.Service
	analytics      *analytics.Service
	challenges     *challenge.Service
	recordings     *recording.Service
	googleClientID string
	app            fs.FS // the built React app, or no index.html when it was not built
}

// NewHandler serves the dashboard from app, the folder that admin-web builds. It offers
// Google sign-in only when googleClientID is set.
func NewHandler(services Services, googleClientID string, app fs.FS) *Handler {
	return &Handler{
		auth: services.Auth, vouchers: services.Vouchers, activity: services.Activity,
		wallet: services.Wallet, earning: services.Earning, analytics: services.Analytics, recordings: services.Recordings,
		challenges:     services.Challenges,
		googleClientID: googleClientID, app: app,
	}
}

// RegisterAPI mounts the operator endpoints under /admin. Only sign-in works without
// an operator session. The routes that shared adds, and /me, also take the access
// token of an operator's app session; the others only take the dashboard's cookie.
func (h *Handler) RegisterAPI(r chi.Router, auth *authhandler.Handler, shared func(chi.Router)) {
	// The cookie is sent by the browser on its own, so a request that changes data
	// must come from this site: Sec-Fetch-Site must say same-origin or, in an older
	// browser, Origin must match the host. Clients that are not browsers send neither.
	crossOrigin := http.NewCrossOriginProtection()
	crossOrigin.SetDenyHandler(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		httpjson.WriteError(w, http.StatusForbidden, "cross_site_request")
	}))

	r.Route("/admin", func(r chi.Router) {
		r.Use(secureHeaders, crossOrigin.Handler)
		r.Get("/login", h.loginOptions)
		r.Post("/login", h.login)
		r.Group(func(r chi.Router) {
			r.Use(h.requireOperatorOrToken(auth))
			r.Get("/me", h.me)
			shared(r)
		})
		r.Group(func(r chi.Router) {
			r.Use(h.requireOperator)
			r.Post("/logout", h.logout)
			r.Get("/partners", h.partners)
			r.Post("/partners", h.createPartner)
			r.Put("/partners/{id}", h.renamePartner)
			r.Get("/campaigns", h.campaigns)
			r.Post("/campaigns", h.createCampaign)
			r.Get("/campaigns/{id}", h.campaign)
			r.Put("/campaigns/{id}", h.updateCampaign)
			r.Put("/campaigns/{id}/active", h.setActive)
			r.Post("/campaigns/{id}/codes", h.importCodes)
			r.Get("/challenges", h.listChallenges)
			r.Post("/challenges", h.createChallenge)
			r.Get("/challenges/{id}", h.challenge)
			r.Put("/challenges/{id}", h.updateChallenge)
			r.Put("/challenges/{id}/active", h.setChallengeActive)
			r.Get("/holds", h.holds)
			r.Post("/holds/{id}/decision", h.decideHold)
			r.Get("/users", h.users)
			r.Get("/users/{id}", h.user)
			r.Post("/users/{id}/earning", h.setEarning)
			r.Post("/users/{id}/step-flags/{flag}/reviews", h.reviewFlag)
			r.Get("/analytics", h.report)
		})
	})
}

// requireOperator accepts the dashboard's cookie.
func (h *Handler) requireOperator(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		cookie, err := r.Cookie(cookieName)
		if err != nil {
			httpjson.WriteError(w, http.StatusUnauthorized, "invalid_session")
			return
		}
		session, err := h.auth.OperatorSession(r.Context(), cookie.Value)
		switch {
		case errors.Is(err, service.ErrInvalidSession):
			setCookie(w, r, "")
			httpjson.WriteError(w, http.StatusUnauthorized, "invalid_session")
		case errors.Is(err, service.ErrNotOperator):
			setCookie(w, r, "")
			httpjson.WriteError(w, http.StatusForbidden, "forbidden")
		case err != nil:
			internalError(w, r, err)
		default:
			next.ServeHTTP(w, r.WithContext(authhandler.WithSession(r.Context(), session)))
		}
	})
}

// requireOperatorOrToken checks the access token when a request has one, and the
// cookie otherwise.
func (h *Handler) requireOperatorOrToken(auth *authhandler.Handler) func(http.Handler) http.Handler {
	return func(next http.Handler) http.Handler {
		byToken := auth.RequireAuth(auth.RequireRole(service.RoleOperator)(next))
		byCookie := h.requireOperator(next)
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			if r.Header.Get("Authorization") != "" {
				byToken.ServeHTTP(w, r)
				return
			}
			byCookie.ServeHTTP(w, r)
		})
	}
}

// me says who is signed in.
func (h *Handler) me(w http.ResponseWriter, r *http.Request) {
	session, _ := authhandler.SessionFromContext(r.Context())
	httpjson.Write(w, http.StatusOK, struct {
		ID    string       `json:"id"`
		Email string       `json:"email"`
		Role  service.Role `json:"role"`
	}{ID: session.User.ID, Email: session.User.Email, Role: session.Role})
}

// loginOptions gives the sign-in page the public OAuth client ID that Google's
// button needs, or null when Google sign-in is off.
func (h *Handler) loginOptions(w http.ResponseWriter, _ *http.Request) {
	var clientID *string
	if h.googleClientID != "" {
		clientID = &h.googleClientID
	}
	httpjson.Write(w, http.StatusOK, struct {
		GoogleClientID *string `json:"google_client_id"`
	}{clientID})
}

func (h *Handler) login(w http.ResponseWriter, r *http.Request) {
	var request struct {
		Email    string `json:"email"`
		Password string `json:"password"`
	}
	if !httpjson.Read(w, r, &request) {
		httpjson.WriteError(w, http.StatusBadRequest, "invalid_request")
		return
	}
	session, err := h.auth.SignInWithPassword(r.Context(), request.Email, request.Password)
	err = h.startSession(w, r, session, err)
	switch {
	case errors.Is(err, service.ErrInvalidCredentials), errors.Is(err, service.ErrInvalidSession):
		httpjson.WriteError(w, http.StatusUnauthorized, "invalid_credentials")
	case errors.Is(err, service.ErrNotOperator):
		httpjson.WriteError(w, http.StatusForbidden, "forbidden")
	case errors.Is(err, service.ErrPasswordLimited):
		w.Header().Set("Retry-After", "900")
		httpjson.WriteError(w, http.StatusTooManyRequests, "retry_later")
	case errors.Is(err, service.ErrPasswordBusy):
		httpjson.WriteError(w, http.StatusServiceUnavailable, "password_unavailable")
	case err != nil:
		internalError(w, r, err)
	default:
		w.WriteHeader(http.StatusNoContent)
	}
}

// loginWithGoogle takes the form that Google's sign-in page posts from its own site.
// Its address is registered with Google, so it stays under /admin.
func (h *Handler) loginWithGoogle(w http.ResponseWriter, r *http.Request) {
	r.Body = http.MaxBytesReader(w, r.Body, maxBodySize)
	// Google sets the same token as a cookie on this site and as a form field.
	cookie, err := r.Cookie("g_csrf_token")
	if r.ParseForm() != nil || err != nil || cookie.Value == "" ||
		subtle.ConstantTimeCompare([]byte(cookie.Value), []byte(r.PostForm.Get("g_csrf_token"))) != 1 {
		http.Redirect(w, r, "/admin/login?notice=failed", http.StatusSeeOther)
		return
	}
	session, err := h.auth.SignIn(r.Context(), r.PostForm.Get("credential"))
	err = h.startSession(w, r, session, err)
	target := "/admin/campaigns"
	switch {
	case errors.Is(err, service.ErrNotOperator):
		target = "/admin/login?notice=forbidden"
	case errors.Is(err, service.ErrInvalidIdentity), errors.Is(err, service.ErrInvalidSession):
		target = "/admin/login?notice=failed"
	case err != nil:
		log.Printf("admin %s %s: %v", r.Method, r.URL.Path, err)
		target = "/admin/login?notice=failed"
	}
	http.Redirect(w, r, target, http.StatusSeeOther)
}

// startSession turns a completed sign-in into the dashboard's cookie. It returns err
// when the sign-in itself failed.
func (h *Handler) startSession(w http.ResponseWriter, r *http.Request, session service.Session, err error) error {
	if err != nil {
		return err
	}
	token, err := h.auth.StartOperatorSession(r.Context(), session)
	if err != nil {
		return err
	}
	setCookie(w, r, token)
	return nil
}

func (h *Handler) logout(w http.ResponseWriter, r *http.Request) {
	cookie, err := r.Cookie(cookieName)
	if err == nil {
		err = h.auth.Logout(r.Context(), cookie.Value)
	}
	if err != nil {
		internalError(w, r, err)
		return
	}
	setCookie(w, r, "")
	w.WriteHeader(http.StatusNoContent)
}

// setCookie stores the session token, or removes it when token is empty. Only the
// operator endpoints receive it, and never on a request from another site.
func setCookie(w http.ResponseWriter, r *http.Request, token string) {
	maxAge := int(service.OperatorSessionTTL.Seconds())
	if token == "" {
		maxAge = -1
	}
	http.SetCookie(w, &http.Cookie{
		Name: cookieName, Value: token, Path: cookiePath, MaxAge: maxAge,
		HttpOnly: true, Secure: !isLocal(r.Host), SameSite: http.SameSiteStrictMode,
	})
}

func isLocal(host string) bool {
	if name, _, err := net.SplitHostPort(host); err == nil {
		host = name
	}
	return host == "localhost" || host == "127.0.0.1"
}

func operatorID(ctx context.Context) string {
	user, _ := authhandler.UserFromContext(ctx)
	return user.ID
}

func internalError(w http.ResponseWriter, r *http.Request, err error) {
	log.Printf("admin %s %s: %v", r.Method, r.URL.Path, err)
	httpjson.WriteError(w, http.StatusInternalServerError, "internal_error")
}

// utc keeps an optional time optional.
func utc(value *time.Time) *time.Time {
	if value == nil {
		return nil
	}
	result := value.UTC()
	return &result
}
