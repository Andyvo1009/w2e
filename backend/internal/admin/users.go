package admin

import (
	"errors"
	"net/http"
	"strconv"
	"strings"
	"uuid"

	"github.com/Andyvo1009/w2e/backend/internal/activity"
	"github.com/Andyvo1009/w2e/backend/internal/auth/service"
	"github.com/Andyvo1009/w2e/backend/internal/earning"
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

// formatSigned shows a ledger amount with its sign, such as +1.000 or −250.
func formatSigned(value int32) string {
	if value < 0 {
		return "−" + formatCount(-int(value))
	}
	return "+" + formatCount(int(value))
}
