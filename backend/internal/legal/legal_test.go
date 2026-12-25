package legal

import (
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/go-chi/chi/v5"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func request(t *testing.T, supportEmail, method, path string) *httptest.ResponseRecorder {
	t.Helper()
	handler, err := NewHandler(supportEmail)
	require.NoError(t, err)
	router := chi.NewRouter()
	handler.Register(router)
	res := httptest.NewRecorder()
	router.ServeHTTP(res, httptest.NewRequest(method, path, nil))
	return res
}

func TestPagesArePublicDrafts(t *testing.T) {
	for path, title := range map[string]string{"/privacy": "Chính sách quyền riêng tư", "/terms": "Điều khoản sử dụng"} {
		t.Run(path, func(t *testing.T) {
			res := request(t, "", http.MethodGet, path)
			require.Equal(t, http.StatusOK, res.Code)
			body := res.Body.String()
			assert.Contains(t, body, "<h1>"+title+"</h1>")
			assert.Contains(t, body, "bản dự thảo cho chương trình thử nghiệm")
			assert.NotContains(t, body, "<script")
			assert.Equal(t, "text/html; charset=utf-8", res.Header().Get("Content-Type"))
			assert.Equal(t, "public, max-age=3600", res.Header().Get("Cache-Control"))
			assert.Equal(t, "nosniff", res.Header().Get("X-Content-Type-Options"))
			assert.Contains(t, res.Header().Get("Content-Security-Policy"), "default-src 'none'")
			assert.Empty(t, res.Header().Get("Set-Cookie"))
			assert.Equal(t, http.StatusOK, request(t, "", http.MethodHead, path).Code)
		})
	}
}

func TestContactIsOptionalAndEscaped(t *testing.T) {
	for _, path := range []string{"/privacy", "/terms"} {
		assert.NotContains(t, request(t, "", http.MethodGet, path).Body.String(), "mailto:")
		assert.Contains(t, request(t, "help@example.com", http.MethodGet, path).Body.String(),
			`<a href="mailto:help@example.com">help@example.com</a>`)
		assert.NotContains(t, request(t, `"<b>x</b>"@example.com`, http.MethodGet, path).Body.String(), "<b>")
	}
}
