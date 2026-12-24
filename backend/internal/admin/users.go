package admin

import (
	"errors"
	"fmt"
	"math"
	"net/http"
	"strconv"
	"strings"
	"time"
	"uuid"

	"github.com/Andyvo1009/w2e/backend/internal/activity"
	"github.com/Andyvo1009/w2e/backend/internal/auth/service"
	"github.com/Andyvo1009/w2e/backend/internal/earning"
	"github.com/Andyvo1009/w2e/backend/internal/recording"
	"github.com/Andyvo1009/w2e/backend/internal/voucher"
	"github.com/Andyvo1009/w2e/backend/internal/wallet"
	"github.com/go-chi/chi/v5"
)

const (
	usersPerSearch = 50
	maxQueryLength = 200
	// The user page shows the latest of each list; older entries are rarely needed
	// to decide on a suspension.
	userPageRows = 50
)

var ruleLabels = map[activity.Rule]string{
	activity.RuleImpossibleVolume: "Số bước không thể đạt",
	activity.RuleHighVolume:       "Số bước rất cao",
	activity.RuleHighRate:         "Tăng bước quá nhanh",
	activity.RuleStepJump:         "Số bước tăng đột ngột",
	activity.RuleGPSSpeed:         "GPS: nhanh hơn đi bộ, chạy bộ",
	activity.RuleGPSErrors:        "GPS: nhiều điểm lỗi",
	activity.RuleGPSDistance:      "GPS: quãng đường vượt số bước",
}

var reasonLabels = map[wallet.Reason]string{
	wallet.ReasonDailyAward: "Điểm từ bước chân",
	wallet.ReasonRedemption: "Đổi ưu đãi",
	wallet.ReasonAdjustment: "Điều chỉnh",
}

func (h *Handler) userList(w http.ResponseWriter, r *http.Request) {
	query := strings.TrimSpace(r.URL.Query().Get("q"))
	if len(query) > maxQueryLength {
		query = query[:maxQueryLength]
	}
	accounts, err := h.auth.FindAccounts(r.Context(), query, usersPerSearch)
	if err != nil {
		h.internalError(w, r, err)
		return
	}
	h.render(w, r, http.StatusOK, "users", "Người dùng", struct {
		Query    string
		Accounts []service.Account
		Limit    int
	}{query, accounts, usersPerSearch})
}

type flagRow struct {
	activity.Flag
	RuleLabel string
}

type transactionRow struct {
	wallet.Transaction
	ReasonLabel string
}

// gpsRow is a recording with what the GPS review measured on it.
type gpsRow struct {
	recording.Summary
	recording.Signals
}

// gpsDay is a day's recorded distance against its steps. Steps is nil when the
// phone synced none that day.
type gpsDay struct {
	Day            time.Time
	DistanceMeters int64
	Steps          *int32
	MetersPerStep  *float64
	TooFar         bool
}

// gpsLimits are the review limits, shown next to the evidence.
var gpsLimits = struct {
	WalkSpeed, RunSpeed, RejectedShare, MetersPerStep float64
}{recording.MaxWalkSpeed, recording.MaxRunSpeed, recording.MaxRejectedShare, recording.MaxMetersPerStep}

type userData struct {
	Account      service.Account
	Earning      earning.Status
	Balance      int32
	Transactions []transactionRow
	MoreHistory  bool
	Redemptions  []voucher.OwnedRedemption
	MoreVouchers bool
	Flags        []flagRow
	Open         int // flags without a review
	Recordings   []gpsRow
	MoreGPS      bool
	GPSDays      []gpsDay
	GPSLimits    any
	Note         string
	NoteError    string
	ReviewError  string
	ReviewFlag   int64
}

func (h *Handler) userPage(w http.ResponseWriter, r *http.Request) {
	h.renderUser(w, r, http.StatusOK, userData{})
}

// renderUser fills in the user's records around data, which carries any rejected form.
func (h *Handler) renderUser(w http.ResponseWriter, r *http.Request, status int, data userData) {
	id := chi.URLParam(r, "id")
	if _, err := uuid.Parse(id); err != nil {
		h.fail(w, r, http.StatusNotFound)
		return
	}
	var err error
	data.Account, err = h.auth.Account(r.Context(), id)
	if errors.Is(err, service.ErrAccountNotFound) {
		h.fail(w, r, http.StatusNotFound)
		return
	}
	if err == nil {
		data.Earning, err = h.earning.Status(r.Context(), id, userPageRows)
	}
	if err == nil {
		data.Balance, err = h.wallet.Balance(r.Context(), id)
	}
	if err == nil {
		var transactions []wallet.Transaction
		var next int64
		transactions, next, err = h.wallet.Transactions(r.Context(), id, 0, userPageRows)
		data.MoreHistory = next != 0
		for _, t := range transactions {
			data.Transactions = append(data.Transactions, transactionRow{t, reasonLabels[t.Reason]})
		}
	}
	if err == nil {
		var next *voucher.RedemptionPosition
		data.Redemptions, next, err = h.vouchers.Redemptions(r.Context(), id, nil, userPageRows)
		data.MoreVouchers = next != nil
	}
	if err == nil {
		var flags []activity.Flag
		flags, err = h.activity.UserFlags(r.Context(), id, userPageRows)
		for _, f := range flags {
			data.Flags = append(data.Flags, flagRow{f, ruleLabels[f.Rule]})
			if f.Review == nil {
				data.Open++
			}
		}
	}
	if err == nil && h.recordings != nil {
		err = h.gpsEvidence(r, id, &data)
	}
	if err != nil {
		h.internalError(w, r, err)
		return
	}
	title := data.Account.Email
	if title == "" {
		title = "Người dùng"
	}
	h.render(w, r, status, "user", title, data)
}

// gpsEvidence fills in the user's latest recordings and, for their days, the
// recorded distance against the day's steps.
func (h *Handler) gpsEvidence(r *http.Request, userID string, data *userData) error {
	summaries, next, err := h.recordings.Recordings(r.Context(), userID, nil, userPageRows)
	if err != nil {
		return err
	}
	data.MoreGPS, data.GPSLimits = next != nil, gpsLimits
	distances := map[time.Time]int64{}
	var keys []activity.UserDay
	for _, s := range summaries {
		data.Recordings = append(data.Recordings, gpsRow{s, recording.RecordingSignals(s)})
		day := recording.Day(s.StartedAt)
		if _, seen := distances[day]; !seen {
			keys = append(keys, activity.UserDay{UserID: userID, Day: day})
		}
		distances[day] += int64(s.DistanceMeters)
	}
	totals, err := h.activity.StepTotals(r.Context(), keys)
	if err != nil {
		return err
	}
	for _, key := range keys {
		row := gpsDay{Day: key.Day, DistanceMeters: distances[key.Day]}
		if total, ok := totals[key]; ok {
			row.Steps = &total.Steps
			if perStep, tooFar, judged := recording.DaySignal(row.DistanceMeters, total.Steps); judged {
				row.MetersPerStep, row.TooFar = &perStep, tooFar
			}
		}
		data.GPSDays = append(data.GPSDays, row)
	}
	return nil
}

// setEarning suspends earning when the form says suspended=true and restores it otherwise.
func (h *Handler) setEarning(w http.ResponseWriter, r *http.Request) {
	if !readForm(w, r) {
		h.fail(w, r, http.StatusBadRequest)
		return
	}
	id := chi.URLParam(r, "id")
	if _, err := uuid.Parse(id); err != nil {
		h.fail(w, r, http.StatusNotFound)
		return
	}
	suspended := r.PostForm.Get("suspended") == "true"
	note := r.PostForm.Get("note")
	err := h.earning.SetSuspended(r.Context(), id, operatorOf(r).User.ID, suspended, note)
	switch {
	case errors.Is(err, earning.ErrUserNotFound):
		h.fail(w, r, http.StatusNotFound)
	case errors.Is(err, earning.ErrInvalidNote):
		h.renderUser(w, r, http.StatusBadRequest, userData{Note: note, NoteError: "Nhập lý do, tối đa 500 ký tự."})
	case err != nil:
		h.internalError(w, r, err)
	default:
		notice := "earning-restored"
		if suspended {
			notice = "earning-suspended"
		}
		http.Redirect(w, r, "/admin/users/"+id+"?notice="+notice, http.StatusSeeOther)
	}
}

func (h *Handler) reviewFlag(w http.ResponseWriter, r *http.Request) {
	if !readForm(w, r) {
		h.fail(w, r, http.StatusBadRequest)
		return
	}
	id := chi.URLParam(r, "id")
	flagID, err := strconv.ParseInt(chi.URLParam(r, "flag"), 10, 64)
	if _, idErr := uuid.Parse(id); err != nil || idErr != nil {
		h.fail(w, r, http.StatusNotFound)
		return
	}
	// The flag must belong to the user in the address, so a page for one user
	// cannot review another user's flag.
	_, err = h.activity.ReviewUserFlag(r.Context(), id, flagID, activity.Review{
		OperatorID: operatorOf(r).User.ID,
		Decision:   activity.Decision(r.PostForm.Get("decision")),
		Note:       strings.TrimSpace(r.PostForm.Get("note")),
	})
	switch {
	case errors.Is(err, activity.ErrFlagNotFound):
		h.fail(w, r, http.StatusNotFound)
	case errors.Is(err, activity.ErrInvalidReview):
		h.renderUser(w, r, http.StatusBadRequest, userData{ReviewFlag: flagID, ReviewError: "Chọn kết luận. Ghi chú tối đa 500 ký tự."})
	case err != nil:
		h.internalError(w, r, err)
	default:
		http.Redirect(w, r, "/admin/users/"+id+"?notice=flag-reviewed#flags", http.StatusSeeOther)
	}
}

func operatorOf(r *http.Request) service.SessionRecord {
	session, _ := r.Context().Value(sessionKey{}).(service.SessionRecord)
	return session
}

// formatSpeed shows meters a second as km/h with a decimal comma, such as 10,8 km/h.
func formatSpeed(metersPerSecond float64) string {
	return decimal(metersPerSecond*3.6) + " km/h"
}

// formatShare shows a share as a whole percentage, such as 31%.
func formatShare(share float64) string {
	return strconv.Itoa(int(math.Round(share*100))) + "%"
}

// formatPerStep shows meters a step, such as 1,6 m/bước.
func formatPerStep(meters float64) string {
	return decimal(meters) + " m/bước"
}

// formatMinutes shows seconds as minutes, or hours and minutes.
func formatMinutes(seconds int32) string {
	minutes := int(math.Round(float64(seconds) / 60))
	if minutes < 60 {
		return strconv.Itoa(minutes) + " phút"
	}
	return fmt.Sprintf("%d giờ %02d phút", minutes/60, minutes%60)
}

// formatMeasured shows what a GPS rule measured, or nothing for a step rule.
func formatMeasured(rule activity.Rule, measured *float64) string {
	if measured == nil {
		return ""
	}
	switch rule {
	case activity.RuleGPSSpeed:
		return formatSpeed(*measured)
	case activity.RuleGPSErrors:
		return formatShare(*measured) + " điểm lỗi"
	case activity.RuleGPSDistance:
		return formatPerStep(*measured)
	}
	return ""
}

func decimal(value float64) string {
	return strings.Replace(strconv.FormatFloat(value, 'f', 1, 64), ".", ",", 1)
}

// formatSigned shows a ledger amount with its sign, such as +1.000 or −250.
func formatSigned(value int32) string {
	if value < 0 {
		return "−" + formatCount(-int(value))
	}
	return "+" + formatCount(int(value))
}
