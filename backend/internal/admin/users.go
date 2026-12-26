package admin

import (
	"errors"
	"net/http"
	"strconv"
	"strings"
	"time"
	"unicode/utf8"
	"uuid"

	"github.com/Andyvo1009/w2e/backend/internal/activity"
	"github.com/Andyvo1009/w2e/backend/internal/auth/service"
	"github.com/Andyvo1009/w2e/backend/internal/earning"
	"github.com/Andyvo1009/w2e/backend/internal/httpjson"
	"github.com/Andyvo1009/w2e/backend/internal/recording"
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

type accountResponse struct {
	ID        string       `json:"id"`
	Email     string       `json:"email"`
	FullName  string       `json:"full_name"`
	Role      service.Role `json:"role"`
	CreatedAt time.Time    `json:"created_at"`
}

func newAccountResponse(a service.Account) accountResponse {
	return accountResponse{a.ID, a.Email, a.FullName, a.Role, a.CreatedAt.UTC()}
}

func (h *Handler) users(w http.ResponseWriter, r *http.Request) {
	query := strings.TrimSpace(r.URL.Query().Get("q"))
	if !utf8.ValidString(query) || strings.ContainsRune(query, 0) || utf8.RuneCountInString(query) > maxQueryLength {
		httpjson.WriteError(w, http.StatusBadRequest, "invalid_request")
		return
	}
	accounts, err := h.auth.FindAccounts(r.Context(), query, usersPerSearch)
	if err != nil {
		internalError(w, r, err)
		return
	}
	response := make([]accountResponse, len(accounts))
	for i, account := range accounts {
		response[i] = newAccountResponse(account)
	}
	httpjson.Write(w, http.StatusOK, struct {
		Users []accountResponse `json:"users"`
		Limit int               `json:"limit"` // a full list may leave matches out
	}{response, usersPerSearch})
}

type earningResponse struct {
	Suspended bool `json:"suspended"`
	// HeldPoints are what restoring a suspended account credits.
	HeldPoints int64 `json:"held_points"`
	// UnderReviewPoints wait for a decision on their day, suspended or not.
	UnderReviewPoints int64           `json:"under_review_points"`
	Changes           []earningChange `json:"changes"`
}

type earningChange struct {
	Suspended  bool      `json:"suspended"`
	Note       string    `json:"note"`
	OperatorID string    `json:"operator_id"`
	CreatedAt  time.Time `json:"created_at"`
}

type transactionResponse struct {
	ID           string        `json:"id"`
	Amount       int32         `json:"amount"`
	Reason       wallet.Reason `json:"reason"`
	Reference    string        `json:"reference"`
	BalanceAfter int32         `json:"balance_after"`
	CreatedAt    time.Time     `json:"created_at"`
}

type redemptionResponse struct {
	ID          string    `json:"id"`
	CampaignID  string    `json:"campaign_id"`
	Title       string    `json:"title"`
	Partner     string    `json:"partner"`
	Code        string    `json:"code"`
	PointsPrice int32     `json:"points_price"`
	RedeemedAt  time.Time `json:"redeemed_at"`
	ExpiresAt   time.Time `json:"expires_at"`
	Expired     bool      `json:"expired"`
}

type gpsResponse struct {
	Limits         gpsLimits      `json:"limits"`
	Recordings     []gpsRecording `json:"recordings"`
	MoreRecordings bool           `json:"more_recordings"`
	Days           []gpsDay       `json:"days"`
}

// gpsLimits are the review limits, shown next to the evidence.
type gpsLimits struct {
	WalkSpeedMPS  float64 `json:"walk_speed_mps"`
	RunSpeedMPS   float64 `json:"run_speed_mps"`
	RejectedShare float64 `json:"rejected_share"`
	MetersPerStep float64 `json:"meters_per_step"`
}

// gpsRecording is a recording with what the GPS review measured on it, never its route.
type gpsRecording struct {
	ID             string         `json:"id"`
	Kind           recording.Kind `json:"kind"`
	StartedAt      time.Time      `json:"started_at"`
	DistanceMeters int32          `json:"distance_meters"`
	MovingSeconds  int32          `json:"moving_seconds"`
	SpeedMPS       *float64       `json:"speed_mps"`
	TooFast        bool           `json:"too_fast"`
	RejectedShare  *float64       `json:"rejected_share"`
	TooManyErrors  bool           `json:"too_many_errors"`
}

// gpsDay is a day's recorded distance against its steps. Steps is null when the
// phone synced none that day.
type gpsDay struct {
	Date           string   `json:"date"`
	DistanceMeters int64    `json:"distance_meters"`
	Steps          *int32   `json:"steps"`
	MetersPerStep  *float64 `json:"meters_per_step"`
	TooFar         bool     `json:"too_far"`
}

type userResponse struct {
	accountResponse
	Balance          int32                   `json:"balance"`
	Earning          earningResponse         `json:"earning"`
	Flags            []activity.FlagResponse `json:"flags"`
	Transactions     []transactionResponse   `json:"transactions"`
	MoreTransactions bool                    `json:"more_transactions"`
	Redemptions      []redemptionResponse    `json:"redemptions"`
	MoreRedemptions  bool                    `json:"more_redemptions"`
	GPS              *gpsResponse            `json:"gps"`
}

func (h *Handler) user(w http.ResponseWriter, r *http.Request) {
	id, ok := userID(w, r)
	if !ok {
		return
	}
	response, err := h.readUser(r, id)
	switch {
	case errors.Is(err, service.ErrAccountNotFound):
		httpjson.WriteError(w, http.StatusNotFound, "user_not_found")
	case err != nil:
		internalError(w, r, err)
	default:
		httpjson.Write(w, http.StatusOK, response)
	}
}

func (h *Handler) readUser(r *http.Request, id string) (*userResponse, error) {
	ctx := r.Context()
	account, err := h.auth.Account(ctx, id)
	if err != nil {
		return nil, err
	}
	response := &userResponse{accountResponse: newAccountResponse(account)}

	status, err := h.earning.Status(ctx, id, userPageRows)
	if err != nil {
		return nil, err
	}
	response.Earning = earningResponse{status.Suspended, status.Held, status.UnderReview, make([]earningChange, len(status.Changes))}
	for i, c := range status.Changes {
		response.Earning.Changes[i] = earningChange{c.Suspended, c.Note, c.OperatorID, c.CreatedAt.UTC()}
	}

	if response.Balance, err = h.wallet.Balance(ctx, id); err != nil {
		return nil, err
	}
	transactions, next, err := h.wallet.Transactions(ctx, id, 0, userPageRows)
	if err != nil {
		return nil, err
	}
	response.MoreTransactions, response.Transactions = next != 0, make([]transactionResponse, len(transactions))
	for i, t := range transactions {
		response.Transactions[i] = transactionResponse{
			strconv.FormatInt(t.ID, 10), t.Amount, t.Reason, t.Reference, t.BalanceAfter, t.CreatedAt.UTC(),
		}
	}

	redemptions, more, err := h.vouchers.Redemptions(ctx, id, nil, userPageRows)
	if err != nil {
		return nil, err
	}
	response.MoreRedemptions, response.Redemptions = more != nil, make([]redemptionResponse, len(redemptions))
	for i, v := range redemptions {
		response.Redemptions[i] = redemptionResponse{
			ID: v.ID, CampaignID: v.VoucherID, Title: v.Title, Partner: v.Partner, Code: v.Code, PointsPrice: v.PointsPrice,
			RedeemedAt: v.RedeemedAt.UTC(), ExpiresAt: v.ExpiresAt.UTC(), Expired: v.Expired,
		}
	}

	flags, err := h.activity.UserFlags(ctx, id, userPageRows)
	if err != nil {
		return nil, err
	}
	response.Flags = activity.NewFlagResponses(flags)
	if h.recordings != nil {
		if response.GPS, err = h.gpsEvidence(r, id); err != nil {
			return nil, err
		}
	}
	return response, nil
}

// gpsEvidence returns the user's latest recordings and, for their days, the recorded
// distance against the day's steps.
func (h *Handler) gpsEvidence(r *http.Request, userID string) (*gpsResponse, error) {
	summaries, next, err := h.recordings.Recordings(r.Context(), userID, nil, userPageRows)
	if err != nil {
		return nil, err
	}
	evidence := &gpsResponse{
		Limits:         gpsLimits{recording.MaxWalkSpeed, recording.MaxRunSpeed, recording.MaxRejectedShare, recording.MaxMetersPerStep},
		Recordings:     make([]gpsRecording, len(summaries)),
		MoreRecordings: next != nil,
	}
	distances := map[time.Time]int64{}
	var keys []activity.UserDay
	for i, s := range summaries {
		signals := recording.RecordingSignals(s)
		evidence.Recordings[i] = gpsRecording{
			ID: s.ID, Kind: s.Kind, StartedAt: s.StartedAt.UTC(), DistanceMeters: s.DistanceMeters, MovingSeconds: s.MovingSeconds,
			SpeedMPS: signals.Speed, TooFast: signals.TooFast, RejectedShare: signals.RejectedShare, TooManyErrors: signals.TooManyErrors,
		}
		day := recording.Day(s.StartedAt)
		if _, seen := distances[day]; !seen {
			keys = append(keys, activity.UserDay{UserID: userID, Day: day})
		}
		distances[day] += int64(s.DistanceMeters)
	}
	totals, err := h.activity.StepTotals(r.Context(), keys)
	if err != nil {
		return nil, err
	}
	evidence.Days = make([]gpsDay, len(keys))
	for i, key := range keys {
		day := gpsDay{Date: key.Day.Format(time.DateOnly), DistanceMeters: distances[key.Day]}
		if total, ok := totals[key]; ok {
			day.Steps = &total.Steps
			if perStep, tooFar, judged := recording.DaySignal(day.DistanceMeters, total.Steps); judged {
				day.MetersPerStep, day.TooFar = &perStep, tooFar
			}
		}
		evidence.Days[i] = day
	}
	return evidence, nil
}

// setEarning suspends or restores a user's earning.
func (h *Handler) setEarning(w http.ResponseWriter, r *http.Request) {
	id, ok := userID(w, r)
	if !ok {
		return
	}
	var request struct {
		Suspended *bool  `json:"suspended"`
		Note      string `json:"note"`
	}
	if !httpjson.Read(w, r, &request) || request.Suspended == nil {
		httpjson.WriteError(w, http.StatusBadRequest, "invalid_request")
		return
	}
	err := h.earning.SetSuspended(r.Context(), id, operatorID(r.Context()), *request.Suspended, request.Note)
	switch {
	case errors.Is(err, earning.ErrUserNotFound):
		httpjson.WriteError(w, http.StatusNotFound, "user_not_found")
	case errors.Is(err, earning.ErrInvalidNote):
		httpjson.WriteError(w, http.StatusBadRequest, "invalid_note")
	case err != nil:
		internalError(w, r, err)
	default:
		w.WriteHeader(http.StatusNoContent)
	}
}

func (h *Handler) reviewFlag(w http.ResponseWriter, r *http.Request) {
	id, ok := userID(w, r)
	if !ok {
		return
	}
	flagID, err := strconv.ParseInt(chi.URLParam(r, "flag"), 10, 64)
	if err != nil {
		httpjson.WriteError(w, http.StatusNotFound, "flag_not_found")
		return
	}
	var request struct {
		Decision activity.Decision `json:"decision"`
		Note     string            `json:"note"`
	}
	if !httpjson.Read(w, r, &request) {
		httpjson.WriteError(w, http.StatusBadRequest, "invalid_request")
		return
	}
	// The flag must belong to the user in the address, so a page for one user
	// cannot review another user's flag.
	_, err = h.activity.ReviewUserFlag(r.Context(), id, flagID, activity.Review{
		OperatorID: operatorID(r.Context()), Decision: request.Decision, Note: strings.TrimSpace(request.Note),
	})
	switch {
	case errors.Is(err, activity.ErrFlagNotFound):
		httpjson.WriteError(w, http.StatusNotFound, "flag_not_found")
	case errors.Is(err, activity.ErrInvalidReview):
		httpjson.WriteError(w, http.StatusBadRequest, "invalid_review")
	case err != nil:
		internalError(w, r, err)
	default:
		w.WriteHeader(http.StatusNoContent)
	}
}

// userID reads the user in the address, and answers the request itself when it is
// not an ID.
func userID(w http.ResponseWriter, r *http.Request) (string, bool) {
	id, err := uuid.Parse(chi.URLParam(r, "id"))
	if err != nil {
		httpjson.WriteError(w, http.StatusNotFound, "user_not_found")
		return "", false
	}
	return id.String(), true
}
