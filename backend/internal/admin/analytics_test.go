package admin

import (
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/stretchr/testify/assert"
)

func TestAnalyticsPage(t *testing.T) {
	s := newSite(t)
	res := s.send(httptest.NewRequest(http.MethodGet, "/admin/analytics", nil), http.StatusSeeOther)
	assert.Equal(t, "/admin/login", res.Header().Get("Location"), "the report should need an operator")

	s.signInOperator()
	page := s.get("/admin/analytics", http.StatusOK)
	for _, want := range []string{"Báo cáo thử nghiệm", "Quay lại ngày 7 (D7)", "Chi phí trên mỗi người đăng ký", "Bước hợp lệ trung bình mỗi ngày"} {
		assert.Contains(t, page, want)
	}
	assert.Contains(t, s.get("/admin/analytics?from=2020-01-01&to=2020-01-01", http.StatusOK), "trong khoảng đã chọn")
	for _, query := range []string{"from=yesterday", "to=2020-13-01", "from=2020-02-02&to=2020-02-01"} {
		assert.Contains(t, s.get("/admin/analytics?"+query, http.StatusBadRequest), "Nhập ngày hợp lệ", query)
	}
}

func TestShare(t *testing.T) {
	for _, c := range []struct {
		part, total int64
		want        string
	}{{0, 0, "—"}, {1, 3, "33%"}, {2, 3, "67%"}, {1, 2, "50%"}, {3, 3, "100%"}} {
		assert.Equal(t, c.want, share(c.part, c.total))
	}
	assert.Equal(t, "—", vnd(10, 0))
	assert.Equal(t, "12.500 ₫", vnd(25_000, 2))
}
