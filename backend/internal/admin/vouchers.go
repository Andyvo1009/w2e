package admin

import (
	"errors"
	"io"
	"net/http"
	"strconv"
	"strings"
	"time"

	"github.com/Andyvo1009/w2e/backend/internal/httpjson"
	"github.com/Andyvo1009/w2e/backend/internal/voucher"
	"github.com/go-chi/chi/v5"
)

const (
	campaignsPerPage = 50
	maxPage          = 10_000
	maxImportSize    = 2 << 20
	maxListedLines   = 10
)

// status says whether users can redeem a campaign now, and if not, why.
type status string

const (
	statusOff       status = "off"
	statusEnded     status = "ended"
	statusScheduled status = "scheduled"
	statusNoCodes   status = "no_codes"
	statusLive      status = "live"
)

func statusOf(c voucher.Campaign, now time.Time) status {
	switch {
	case !c.Active:
		return statusOff
	case c.EndsAt != nil && !c.EndsAt.After(now):
		return statusEnded
	case c.StartsAt.After(now):
		return statusScheduled
	case c.CodesLeft == 0:
		return statusNoCodes
	default:
		return statusLive
	}
}

type partnerResponse struct {
	ID        string `json:"id"`
	Name      string `json:"name"`
	Campaigns int    `json:"campaigns"`
}

func (h *Handler) partners(w http.ResponseWriter, r *http.Request) {
	partners, err := h.vouchers.Partners(r.Context())
	if err != nil {
		internalError(w, r, err)
		return
	}
	response := make([]partnerResponse, len(partners))
	for i, partner := range partners {
		response[i] = partnerResponse(partner)
	}
	httpjson.Write(w, http.StatusOK, struct {
		Partners []partnerResponse `json:"partners"`
	}{response})
}

func (h *Handler) createPartner(w http.ResponseWriter, r *http.Request) {
	var request struct {
		ID   string `json:"id"`
		Name string `json:"name"`
	}
	if !httpjson.Read(w, r, &request) {
		httpjson.WriteError(w, http.StatusBadRequest, "invalid_request")
		return
	}
	finish(w, r, h.vouchers.CreatePartner(r.Context(), request.ID, request.Name), "partner_not_found")
}

func (h *Handler) renamePartner(w http.ResponseWriter, r *http.Request) {
	var request struct {
		Name string `json:"name"`
	}
	if !httpjson.Read(w, r, &request) {
		httpjson.WriteError(w, http.StatusBadRequest, "invalid_request")
		return
	}
	finish(w, r, h.vouchers.RenamePartner(r.Context(), chi.URLParam(r, "id"), request.Name), "partner_not_found")
}

// campaignDetails are the parts of a campaign that operators can edit.
type campaignDetails struct {
	Title         string           `json:"title"`
	Description   string           `json:"description"`
	Category      voucher.Category `json:"category"`
	PointsPrice   int32            `json:"points_price"`
	Terms         string           `json:"terms"`
	ValidDays     int32            `json:"valid_days"`
	ImageURL      *string          `json:"image_url"`
	StartsAt      *time.Time       `json:"starts_at"`
	EndsAt        *time.Time       `json:"ends_at"`
	UnitCostVND   *int64           `json:"unit_cost_vnd"`
	LimitPerUser  *int32           `json:"limit_per_user"`
	RequiredSteps *int32           `json:"required_steps"`
}

func (d campaignDetails) model() voucher.CampaignDetails {
	details := voucher.CampaignDetails{
		Title: d.Title, Description: d.Description, Category: d.Category, PointsPrice: d.PointsPrice, Terms: d.Terms,
		ValidDays: d.ValidDays, ImageURL: d.ImageURL, EndsAt: d.EndsAt, UnitCostVND: d.UnitCostVND, UserLimit: d.LimitPerUser,
		RequiredSteps: d.RequiredSteps,
	}
	if d.StartsAt != nil { // a missing start stays zero, which the service rejects
		details.StartsAt = *d.StartsAt
	}
	return details
}

type campaignResponse struct {
	ID        string `json:"id"`
	PartnerID string `json:"partner_id"`
	Partner   string `json:"partner"`
	campaignDetails
	Active        bool   `json:"active"`
	Status        status `json:"status"`
	CodesLeft     int    `json:"codes_left"`
	CodesAssigned int    `json:"codes_assigned"`
}

func newCampaignResponse(c voucher.Campaign, now time.Time) campaignResponse {
	return campaignResponse{
		ID: c.ID, PartnerID: c.PartnerID, Partner: c.Partner,
		campaignDetails: campaignDetails{
			Title: c.Title, Description: c.Description, Category: c.Category, PointsPrice: c.PointsPrice, Terms: c.Terms,
			ValidDays: c.ValidDays, ImageURL: c.ImageURL, StartsAt: utc(&c.StartsAt), EndsAt: utc(c.EndsAt),
			UnitCostVND: c.UnitCostVND, LimitPerUser: c.UserLimit, RequiredSteps: c.RequiredSteps,
		},
		Active: c.Active, Status: statusOf(c, now), CodesLeft: c.CodesLeft, CodesAssigned: c.CodesAssigned,
	}
}

// readPage reads the optional page number of a list, which starts at 1.
func readPage(r *http.Request) (int, bool) {
	query := r.URL.Query()
	if !query.Has("page") {
		return 1, true
	}
	page, err := strconv.Atoi(query.Get("page"))
	return page, err == nil && page >= 1 && page <= maxPage
}

func (h *Handler) campaigns(w http.ResponseWriter, r *http.Request) {
	page, ok := readPage(r)
	if !ok {
		httpjson.WriteError(w, http.StatusBadRequest, "invalid_request")
		return
	}
	campaigns, more, err := h.vouchers.Campaigns(r.Context(), page, campaignsPerPage)
	if err != nil {
		internalError(w, r, err)
		return
	}
	response := struct {
		Campaigns []campaignResponse `json:"campaigns"`
		NextPage  *int               `json:"next_page"`
	}{Campaigns: make([]campaignResponse, len(campaigns))}
	if next := page + 1; more {
		response.NextPage = &next
	}
	now := time.Now()
	for i, campaign := range campaigns {
		response.Campaigns[i] = newCampaignResponse(campaign, now)
	}
	httpjson.Write(w, http.StatusOK, response)
}

func (h *Handler) campaign(w http.ResponseWriter, r *http.Request) {
	campaign, err := h.vouchers.Campaign(r.Context(), chi.URLParam(r, "id"))
	switch {
	case errors.Is(err, voucher.ErrNotFound):
		httpjson.WriteError(w, http.StatusNotFound, "campaign_not_found")
	case err != nil:
		internalError(w, r, err)
	default:
		httpjson.Write(w, http.StatusOK, newCampaignResponse(campaign, time.Now()))
	}
}

func (h *Handler) createCampaign(w http.ResponseWriter, r *http.Request) {
	var request struct {
		ID        string `json:"id"`
		PartnerID string `json:"partner_id"`
		campaignDetails
	}
	if !httpjson.ReadLimit(w, r, &request, maxBodySize) {
		httpjson.WriteError(w, http.StatusBadRequest, "invalid_request")
		return
	}
	finish(w, r, h.vouchers.CreateCampaign(r.Context(), request.ID, request.PartnerID, request.model()), "campaign_not_found")
}

func (h *Handler) updateCampaign(w http.ResponseWriter, r *http.Request) {
	var request campaignDetails
	if !httpjson.ReadLimit(w, r, &request, maxBodySize) {
		httpjson.WriteError(w, http.StatusBadRequest, "invalid_request")
		return
	}
	finish(w, r, h.vouchers.UpdateCampaign(r.Context(), chi.URLParam(r, "id"), request.model()), "campaign_not_found")
}

func (h *Handler) setActive(w http.ResponseWriter, r *http.Request) {
	var request struct {
		Active *bool `json:"active"`
	}
	if !httpjson.Read(w, r, &request) || request.Active == nil {
		httpjson.WriteError(w, http.StatusBadRequest, "invalid_request")
		return
	}
	finish(w, r, h.vouchers.SetActive(r.Context(), chi.URLParam(r, "id"), *request.Active), "campaign_not_found")
}

// finish answers a change to a partner or campaign.
func finish(w http.ResponseWriter, r *http.Request, err error, notFound string) {
	var invalid voucher.InvalidFieldsError
	switch {
	case errors.As(err, &invalid):
		httpjson.Write(w, http.StatusBadRequest, struct {
			Code   string          `json:"code"`
			Fields []voucher.Field `json:"fields"`
		}{"invalid_fields", invalid})
	case errors.Is(err, voucher.ErrPartnerExists):
		httpjson.WriteError(w, http.StatusConflict, "partner_exists")
	case errors.Is(err, voucher.ErrNotFound):
		httpjson.WriteError(w, http.StatusNotFound, notFound)
	case err != nil:
		internalError(w, r, err)
	default:
		w.WriteHeader(http.StatusNoContent)
	}
}

// importCodes takes a form with pasted codes or an uploaded text or CSV file.
// Nothing it answers, or logs, holds a code.
func (h *Handler) importCodes(w http.ResponseWriter, r *http.Request) {
	r.Body = http.MaxBytesReader(w, r.Body, maxImportSize)
	if err := r.ParseMultipartForm(maxImportSize); err != nil {
		httpjson.WriteError(w, http.StatusBadRequest, "invalid_request")
		return
	}
	text := r.PostForm.Get("codes")
	uploaded, err := readUpload(r)
	if err != nil {
		internalError(w, r, err)
		return
	}
	if uploaded != "" {
		if strings.TrimSpace(text) != "" {
			httpjson.WriteError(w, http.StatusBadRequest, "codes_and_file")
			return
		}
		text = uploaded
	}

	result, err := h.vouchers.ImportCodes(r.Context(), chi.URLParam(r, "id"), text)
	var invalid voucher.InvalidCodesError
	switch {
	case errors.As(err, &invalid):
		httpjson.Write(w, http.StatusBadRequest, struct {
			Code      string `json:"code"`
			Lines     []int  `json:"lines"` // the first ones to fix
			LineCount int    `json:"line_count"`
		}{"invalid_codes", invalid[:min(len(invalid), maxListedLines)], len(invalid)})
	case errors.Is(err, voucher.ErrNoCodes):
		httpjson.WriteError(w, http.StatusBadRequest, "no_codes")
	case errors.Is(err, voucher.ErrTooManyCodes):
		httpjson.WriteError(w, http.StatusBadRequest, "too_many_codes")
	case errors.Is(err, voucher.ErrNotFound):
		httpjson.WriteError(w, http.StatusNotFound, "campaign_not_found")
	case err != nil:
		internalError(w, r, err)
	default:
		httpjson.Write(w, http.StatusOK, struct {
			Added      int `json:"added"`
			Duplicates int `json:"duplicates"`
			Elsewhere  int `json:"elsewhere"`
		}(result))
	}
}

func readUpload(r *http.Request) (string, error) {
	file, _, err := r.FormFile("file")
	if errors.Is(err, http.ErrMissingFile) {
		return "", nil
	}
	if err != nil {
		return "", err
	}
	defer file.Close()
	content, err := io.ReadAll(file)
	return string(content), err
}
