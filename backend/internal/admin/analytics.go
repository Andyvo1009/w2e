package admin

import (
	"net/http"
	"strconv"
	"time"

	"github.com/Andyvo1009/w2e/backend/internal/analytics"
)

// metric is one line of the report, formatted for display.
type metric struct {
	Label, Value, Detail string
}

type analyticsData struct {
	From, To   string // as typed, so a rejected filter stays in the form
	Error      string
	Funnel     []metric
	Retention  []metric
	Activity   []metric
	Cost       []metric
	Uncosted   int64
	Signups    int
	ComputedAt time.Time
}

func (h *Handler) analyticsPage(w http.ResponseWriter, r *http.Request) {
	query := r.URL.Query()
	data := analyticsData{From: query.Get("from"), To: query.Get("to")}
	var cohort analytics.Cohort
	var ok bool
	if cohort.From, ok = parseDay(data.From); ok {
		cohort.To, ok = parseDay(data.To)
	}
	if !ok || (cohort.From != nil && cohort.To != nil && cohort.To.Before(*cohort.From)) {
		data.Error = "Nhập ngày hợp lệ. Ngày kết thúc không được trước ngày bắt đầu."
		h.render(w, r, http.StatusBadRequest, "analytics", "Báo cáo", data)
		return
	}
	report, err := h.analytics.Report(r.Context(), cohort)
	if err != nil {
		h.internalError(w, r, err)
		return
	}
	data.Signups, data.Uncosted, data.ComputedAt = report.Signups, report.UncostedRedemptions, time.Now()
	of := func(count int) string { return share(int64(count), int64(report.Signups)) }
	data.Funnel = []metric{
		{"Đăng ký", formatCount(report.Signups), ""},
		{"Đồng ý chia sẻ dữ liệu sức khỏe", formatCount(report.Consented), of(report.Consented)},
		{"Đã đồng bộ bước chân", formatCount(report.Synced), of(report.Synced)},
		{"Có điểm", formatCount(report.Earners), of(report.Earners)},
		{"Đã đổi ưu đãi", formatCount(report.Redeemers), of(report.Redeemers)},
	}
	data.Retention = []metric{
		{"Quay lại ngày 1 (D1)", formatCount(report.D1Retained) + " / " + formatCount(report.D1Eligible), share(int64(report.D1Retained), int64(report.D1Eligible))},
		{"Quay lại ngày 7 (D7)", formatCount(report.D7Retained) + " / " + formatCount(report.D7Eligible), share(int64(report.D7Retained), int64(report.D7Eligible))},
	}
	data.Activity = []metric{
		{"Bước hợp lệ trung bình mỗi ngày", ratio(report.AcceptedSteps, report.AwardDays), formatCount(int(report.AwardDays)) + " ngày có điểm"},
		{"Điểm đã trao", formatCount(int(report.PointsAwarded)), ""},
		{"Điểm đã dùng", formatCount(int(report.PointsSpent)), formatCount(int(report.Redemptions)) + " lượt đổi"},
	}
	data.Cost = []metric{
		{"Tổng chi phí thưởng", formatCount(int(report.RewardCostVND)) + " ₫", ""},
		{"Chi phí trên mỗi người đăng ký", vnd(report.RewardCostVND, int64(report.Signups)), ""},
		{"Chi phí trên mỗi người đã đổi", vnd(report.RewardCostVND, int64(report.Redeemers)), ""},
	}
	h.render(w, r, http.StatusOK, "analytics", "Báo cáo", data)
}

// parseDay reads an optional YYYY-MM-DD date as midnight UTC, the way days are stored.
func parseDay(text string) (*time.Time, bool) {
	if text == "" {
		return nil, true
	}
	day, err := time.Parse(time.DateOnly, text)
	if err != nil {
		return nil, false
	}
	return &day, true
}

// share is part as a whole percentage of total, or a dash when total is zero.
func share(part, total int64) string {
	if total == 0 {
		return "—"
	}
	return strconv.FormatInt((part*100+total/2)/total, 10) + "%"
}

func ratio(sum, count int64) string {
	if count == 0 {
		return "—"
	}
	return formatCount(int((sum + count/2) / count))
}

func vnd(sum, count int64) string {
	if count == 0 {
		return "—"
	}
	return ratio(sum, count) + " ₫"
}
