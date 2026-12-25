package admin

import (
	"net/http"
	"time"

	"github.com/Andyvo1009/w2e/backend/internal/analytics"
	"github.com/Andyvo1009/w2e/backend/internal/httpjson"
)

type retention struct {
	Eligible int `json:"eligible"`
	Retained int `json:"retained"`
}

type reportResponse struct {
	Signups             int       `json:"signups"`
	Consented           int       `json:"consented"`
	Synced              int       `json:"synced"`
	Earners             int       `json:"earners"`
	Redeemers           int       `json:"redeemers"`
	D1                  retention `json:"d1"`
	D7                  retention `json:"d7"`
	AcceptedSteps       int64     `json:"accepted_steps"`
	AwardDays           int64     `json:"award_days"`
	PointsAwarded       int64     `json:"points_awarded"`
	PointsSpent         int64     `json:"points_spent"`
	Redemptions         int64     `json:"redemptions"`
	RewardCostVND       int64     `json:"reward_cost_vnd"`
	UncostedRedemptions int64     `json:"uncosted_redemptions"`
}

func (h *Handler) report(w http.ResponseWriter, r *http.Request) {
	query := r.URL.Query()
	var cohort analytics.Cohort
	var ok bool
	if cohort.From, ok = parseDay(query.Get("from")); ok {
		cohort.To, ok = parseDay(query.Get("to"))
	}
	if !ok || (cohort.From != nil && cohort.To != nil && cohort.To.Before(*cohort.From)) {
		httpjson.WriteError(w, http.StatusBadRequest, "invalid_request")
		return
	}
	report, err := h.analytics.Report(r.Context(), cohort)
	if err != nil {
		internalError(w, r, err)
		return
	}
	httpjson.Write(w, http.StatusOK, reportResponse{
		Signups: report.Signups, Consented: report.Consented, Synced: report.Synced, Earners: report.Earners, Redeemers: report.Redeemers,
		D1:            retention{report.D1Eligible, report.D1Retained},
		D7:            retention{report.D7Eligible, report.D7Retained},
		AcceptedSteps: report.AcceptedSteps, AwardDays: report.AwardDays,
		PointsAwarded: report.PointsAwarded, PointsSpent: report.PointsSpent, Redemptions: report.Redemptions,
		RewardCostVND: report.RewardCostVND, UncostedRedemptions: report.UncostedRedemptions,
	})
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
