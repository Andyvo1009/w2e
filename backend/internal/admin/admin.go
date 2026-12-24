// Package admin serves the operator pages: server-rendered HTML under /admin with a
// browser sign-in. Business rules stay in the feature services.
package admin

import (
	"bytes"
	"context"
	"crypto/subtle"
	"embed"
	"errors"
	"fmt"
	"html/template"
	"log"
	"net"
	"net/http"
	"time"
	_ "time/tzdata" // minimal server images may lack time zone data

	"github.com/Andyvo1009/w2e/backend/internal/activity"
	"github.com/Andyvo1009/w2e/backend/internal/analytics"
	"github.com/Andyvo1009/w2e/backend/internal/auth/service"
	"github.com/Andyvo1009/w2e/backend/internal/earning"
	"github.com/Andyvo1009/w2e/backend/internal/recording"
	"github.com/Andyvo1009/w2e/backend/internal/voucher"
	"github.com/Andyvo1009/w2e/backend/internal/wallet"
	"github.com/go-chi/chi/v5"
)

const (
	cookieName  = "w2e_admin"
	maxFormSize = 64 << 10
)

//go:embed templates/*.html
var templateFiles embed.FS

//go:embed assets/admin.css
var stylesheet []byte

// Services are the features whose data the operator pages show and change.
type Services struct {
	Auth      *service.Service
	Vouchers  *voucher.Service
	Activity  *activity.Service
	Wallet    *wallet.Service
	Earning   *earning.Service
	Analytics *analytics.Service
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
	recordings     *recording.Service
	googleClientID string
	location       *time.Location
	pages          map[string]*template.Template
}

// NewHandler offers Google sign-in only when googleClientID is set.
func NewHandler(services Services, googleClientID string) (*Handler, error) {
	location, err := time.LoadLocation("Asia/Ho_Chi_Minh")
	if err != nil {
		return nil, fmt.Errorf("load pilot time zone: %w", err)
	}
	h := &Handler{
		auth: services.Auth, vouchers: services.Vouchers, activity: services.Activity,
		wallet: services.Wallet, earning: services.Earning, analytics: services.Analytics, recordings: services.Recordings,
		googleClientID: googleClientID, location: location, pages: map[string]*template.Template{},
	}
	for _, name := range []string{"login", "campaigns", "campaign", "partners", "users", "user", "analytics", "error"} {
		page, err := template.New("layout.html").Funcs(template.FuncMap{
			"count":   formatCount,
			"points":  func(value int32) string { return formatCount(int(value)) },
			"signed":  formatSigned,
			"held":    func(value int64) string { return formatCount(int(value)) },
			"count64": func(value int64) string { return formatCount(int(value)) },
			// Times show in the pilot's zone. Earning days are dates already.
			"time":     func(value time.Time) string { return value.In(location).Format("02/01/2006 15:04") },
			"day":      func(value time.Time) string { return value.Format("02/01/2006") },
			"kmh":      formatSpeed,
			"percent":  formatShare,
			"perstep":  formatPerStep,
			"minutes":  formatMinutes,
			"measured": formatMeasured,
		}).ParseFS(templateFiles, "templates/layout.html", "templates/"+name+".html")
		if err != nil {
			return nil, fmt.Errorf("parse admin page %s: %w", name, err)
		}
		h.pages[name] = page
	}
	return h, nil
}

func (h *Handler) Register(r chi.Router) {
	// Google posts its sign-in result from its own site. That route checks Google's
	// CSRF token instead.
	crossOrigin := http.NewCrossOriginProtection()
	crossOrigin.AddInsecureBypassPattern("POST /admin/login/google")
	crossOrigin.SetDenyHandler(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		h.fail(w, r, http.StatusForbidden)
	}))

	r.Route("/admin", func(r chi.Router) {
		r.Use(secureHeaders, crossOrigin.Handler)
		r.NotFound(func(w http.ResponseWriter, r *http.Request) { h.fail(w, r, http.StatusNotFound) })
		r.Get("/assets/admin.css", serveStylesheet)
		r.Get("/login", h.loginPage)
		r.Post("/login", h.login)
		if h.googleClientID != "" {
			r.Post("/login/google", h.loginWithGoogle)
		}
		r.Group(func(r chi.Router) {
			r.Use(h.requireOperator)
			r.Get("/", func(w http.ResponseWriter, r *http.Request) {
				http.Redirect(w, r, "/admin/campaigns", http.StatusSeeOther)
			})
			r.Post("/logout", h.logout)
			r.Get("/campaigns", h.campaignList)
			r.Post("/campaigns", h.createCampaign)
			r.Get("/campaigns/new", h.newCampaign)
			r.Get("/campaigns/{id}", h.campaignPage)
			r.Post("/campaigns/{id}", h.updateCampaign)
			r.Post("/campaigns/{id}/active", h.setActive)
			r.Post("/campaigns/{id}/codes", h.importCodes)
			r.Get("/partners", h.partnerList)
			r.Post("/partners", h.createPartner)
			r.Post("/partners/{id}", h.renamePartner)
			r.Get("/analytics", h.analyticsPage)
			r.Get("/users", h.userList)
			r.Get("/users/{id}", h.userPage)
			r.Post("/users/{id}/earning", h.setEarning)
			r.Post("/users/{id}/flags/{flag}", h.reviewFlag)
		})
	})
}

type sessionKey struct{}

// requireOperator sends anyone without a valid operator session to the sign-in page.
func (h *Handler) requireOperator(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		cookie, err := r.Cookie(cookieName)
		if err != nil {
			http.Redirect(w, r, "/admin/login", http.StatusSeeOther)
			return
		}
		session, err := h.auth.OperatorSession(r.Context(), cookie.Value)
		switch {
		case errors.Is(err, service.ErrInvalidSession):
			setCookie(w, r, "")
			http.Redirect(w, r, "/admin/login?notice=expired", http.StatusSeeOther)
		case errors.Is(err, service.ErrNotOperator):
			setCookie(w, r, "")
			http.Redirect(w, r, "/admin/login?notice=forbidden", http.StatusSeeOther)
		case err != nil:
			h.internalError(w, r, err)
		default:
			next.ServeHTTP(w, r.WithContext(context.WithValue(r.Context(), sessionKey{}, session)))
		}
	})
}

type loginData struct {
	Email          string
	Error          string
	GoogleClientID string
	GoogleLoginURL string
}

func (h *Handler) loginPage(w http.ResponseWriter, r *http.Request) {
	h.renderLogin(w, r, http.StatusOK, loginData{})
}

func (h *Handler) login(w http.ResponseWriter, r *http.Request) {
	if !readForm(w, r) {
		h.fail(w, r, http.StatusBadRequest)
		return
	}
	email := r.PostForm.Get("email")
	session, err := h.auth.SignInWithPassword(r.Context(), email, r.PostForm.Get("password"))
	h.finishLogin(w, r, session, err, email)
}

func (h *Handler) loginWithGoogle(w http.ResponseWriter, r *http.Request) {
	if !readForm(w, r) {
		h.fail(w, r, http.StatusBadRequest)
		return
	}
	// Google sets the same token as a cookie on this site and as a form field.
	cookie, err := r.Cookie("g_csrf_token")
	if err != nil || cookie.Value == "" || subtle.ConstantTimeCompare([]byte(cookie.Value), []byte(r.PostForm.Get("g_csrf_token"))) != 1 {
		h.fail(w, r, http.StatusForbidden)
		return
	}
	session, err := h.auth.SignIn(r.Context(), r.PostForm.Get("credential"))
	h.finishLogin(w, r, session, err, "")
}

func (h *Handler) finishLogin(w http.ResponseWriter, r *http.Request, session service.Session, err error, email string) {
	var token string
	if err == nil {
		token, err = h.auth.StartOperatorSession(r.Context(), session)
	}
	retry := func(status int, message string) {
		h.renderLogin(w, r, status, loginData{Email: email, Error: message})
	}
	switch {
	case errors.Is(err, service.ErrInvalidCredentials):
		retry(http.StatusUnauthorized, "Email hoặc mật khẩu không đúng.")
	case errors.Is(err, service.ErrInvalidIdentity), errors.Is(err, service.ErrInvalidSession):
		retry(http.StatusUnauthorized, "Không đăng nhập được. Hãy thử lại.")
	case errors.Is(err, service.ErrNotOperator):
		retry(http.StatusForbidden, noAccess)
	case errors.Is(err, service.ErrPasswordLimited):
		w.Header().Set("Retry-After", "900")
		retry(http.StatusTooManyRequests, "Bạn đã thử quá nhiều lần. Hãy đợi 15 phút rồi thử lại.")
	case errors.Is(err, service.ErrPasswordBusy):
		retry(http.StatusServiceUnavailable, "Hệ thống đang bận. Hãy thử lại sau ít giây.")
	case err != nil:
		h.internalError(w, r, err)
	default:
		setCookie(w, r, token)
		http.Redirect(w, r, "/admin/campaigns", http.StatusSeeOther)
	}
}

func (h *Handler) logout(w http.ResponseWriter, r *http.Request) {
	if cookie, err := r.Cookie(cookieName); err == nil {
		if err := h.auth.Logout(r.Context(), cookie.Value); err != nil {
			h.internalError(w, r, err)
			return
		}
	}
	setCookie(w, r, "")
	http.Redirect(w, r, "/admin/login", http.StatusSeeOther)
}

func (h *Handler) renderLogin(w http.ResponseWriter, r *http.Request, status int, data loginData) {
	if h.googleClientID != "" {
		data.GoogleClientID = h.googleClientID
		data.GoogleLoginURL = origin(r) + "/admin/login/google"
		// The sources that Google documents for its sign-in button, which also needs
		// inline styles to lay itself out.
		w.Header().Set("Content-Security-Policy", contentPolicy+
			"; script-src https://accounts.google.com/gsi/client; frame-src https://accounts.google.com/gsi/"+
			"; connect-src https://accounts.google.com/gsi/; style-src 'self' 'unsafe-inline' https://accounts.google.com/gsi/style")
	}
	h.render(w, r, status, "login", "Đăng nhập", data)
}

const contentPolicy = "default-src 'none'; img-src data:; form-action 'self'; frame-ancestors 'none'; base-uri 'none'"

func secureHeaders(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		header := w.Header()
		header.Set("Cache-Control", "no-store")
		header.Set("Content-Security-Policy", contentPolicy+"; style-src 'self'")
		header.Set("Referrer-Policy", "strict-origin-when-cross-origin")
		header.Set("X-Content-Type-Options", "nosniff")
		next.ServeHTTP(w, r)
	})
}

// setCookie stores the session token, or removes it when token is empty. Lax keeps
// the cookie on the redirect that follows Google's cross-site sign-in post.
func setCookie(w http.ResponseWriter, r *http.Request, token string) {
	maxAge := int(service.OperatorSessionTTL.Seconds())
	if token == "" {
		maxAge = -1
	}
	http.SetCookie(w, &http.Cookie{
		Name: cookieName, Value: token, Path: "/admin", MaxAge: maxAge,
		HttpOnly: true, Secure: !isLocal(r.Host), SameSite: http.SameSiteLaxMode,
	})
}

// origin assumes HTTPS everywhere except on the developer's own machine, because the
// API runs behind a proxy that ends TLS.
func origin(r *http.Request) string {
	if isLocal(r.Host) {
		return "http://" + r.Host
	}
	return "https://" + r.Host
}

func isLocal(host string) bool {
	if name, _, err := net.SplitHostPort(host); err == nil {
		host = name
	}
	return host == "localhost" || host == "127.0.0.1"
}

func readForm(w http.ResponseWriter, r *http.Request) bool {
	r.Body = http.MaxBytesReader(w, r.Body, maxFormSize)
	return r.ParseForm() == nil
}

type view struct {
	Title    string
	Operator string // empty when nobody is signed in
	Notice   string
	Data     any
}

func (h *Handler) render(w http.ResponseWriter, r *http.Request, status int, page, title string, data any) {
	session, _ := r.Context().Value(sessionKey{}).(service.SessionRecord)
	v := view{Title: title, Notice: notices[r.URL.Query().Get("notice")], Data: data}
	if session.ID != "" {
		v.Operator = session.User.Email
		if v.Operator == "" {
			v.Operator = "Nhân viên vận hành"
		}
	}
	var body bytes.Buffer
	if err := h.pages[page].Execute(&body, v); err != nil {
		log.Printf("render admin page %s: %v", page, err)
		http.Error(w, "Có lỗi xảy ra. Hãy thử lại.", http.StatusInternalServerError)
		return
	}
	w.Header().Set("Content-Type", "text/html; charset=utf-8")
	w.WriteHeader(status)
	_, _ = body.WriteTo(w)
}

func (h *Handler) fail(w http.ResponseWriter, r *http.Request, status int) {
	message := map[int]string{
		http.StatusNotFound:            "Không tìm thấy trang này.",
		http.StatusForbidden:           "Yêu cầu bị từ chối. Hãy tải lại trang rồi thử lại.",
		http.StatusBadRequest:          "Biểu mẫu không hợp lệ hoặc quá lớn.",
		http.StatusInternalServerError: "Có lỗi xảy ra. Hãy thử lại.",
	}[status]
	h.render(w, r, status, "error", "Không thực hiện được", message)
}

func (h *Handler) internalError(w http.ResponseWriter, r *http.Request, err error) {
	log.Printf("admin %s %s: %v", r.Method, r.URL.Path, err)
	h.fail(w, r, http.StatusInternalServerError)
}

func serveStylesheet(w http.ResponseWriter, _ *http.Request) {
	w.Header().Set("Content-Type", "text/css; charset=utf-8")
	w.Header().Set("Cache-Control", "public, max-age=300")
	_, _ = w.Write(stylesheet)
}

const noAccess = "Tài khoản này không có quyền vận hành."

// notices are the messages a redirect can show, so a link cannot inject its own text.
var notices = map[string]string{
	"expired":           "Phiên đăng nhập đã hết hạn. Hãy đăng nhập lại.",
	"forbidden":         noAccess,
	"created":           "Đã tạo chiến dịch. Hãy nhập mã rồi bật chiến dịch.",
	"saved":             "Đã lưu thay đổi.",
	"activated":         "Đã bật chiến dịch.",
	"deactivated":       "Đã tắt chiến dịch. Người dùng không còn thấy và không đổi được ưu đãi này.",
	"partner-created":   "Đã thêm đối tác.",
	"partner-saved":     "Đã đổi tên đối tác.",
	"earning-suspended": "Đã tạm dừng tích điểm. Điểm từ bước chân sẽ được giữ lại cho đến khi khôi phục.",
	"earning-restored":  "Đã khôi phục tích điểm. Điểm đang giữ đã được cộng vào ví.",
	"flag-reviewed":     "Đã lưu kết luận.",
}
