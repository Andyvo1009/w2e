package admin

import (
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"strconv"
	"strings"
	"time"
	"uuid"

	"github.com/Andyvo1009/w2e/backend/internal/voucher"
	"github.com/go-chi/chi/v5"
)

const (
	campaignsPerPage = 50
	maxImportSize    = 2 << 20
	inputTime        = "2006-01-02T15:04" // what a datetime-local input sends
)

// fieldErrors explains what each input needs.
var fieldErrors = map[voucher.Field]string{
	voucher.FieldName:        "Nhập tên đối tác, tối đa 100 ký tự.",
	voucher.FieldPartner:     "Chọn một đối tác.",
	voucher.FieldTitle:       "Nhập tên ưu đãi, tối đa 100 ký tự.",
	voucher.FieldDescription: "Mô tả tối đa 500 ký tự.",
	voucher.FieldCategory:    "Chọn một danh mục.",
	voucher.FieldPointsPrice: "Nhập số nguyên từ 1 đến 1.000.000.",
	voucher.FieldTerms:       "Nhập điều kiện sử dụng, tối đa 2.000 ký tự.",
	voucher.FieldValidDays:   "Nhập số ngày từ 1 đến 3.650.",
	voucher.FieldImageURL:    "Nhập địa chỉ ảnh bắt đầu bằng https://.",
	voucher.FieldStartsAt:    "Nhập ngày giờ bắt đầu hợp lệ.",
	voucher.FieldEndsAt:      "Ngày kết thúc phải sau ngày bắt đầu.",
	voucher.FieldUnitCost:    "Nhập số nguyên từ 0 đến 100.000.000, hoặc để trống.",
	voucher.FieldUserLimit:   "Nhập số nguyên từ 1 đến 1.000, hoặc để trống.",
}

type option struct{ Value, Label string }

var categories = []option{
	{string(voucher.CategoryCoffee), "Cà phê"},
	{string(voucher.CategoryFood), "Ăn uống"},
	{string(voucher.CategoryLifestyle), "Phong cách sống"},
}

type campaignRow struct {
	voucher.Campaign
	Status status
}

type status struct{ Label, Style string }

// statusOf says whether users can redeem a campaign now, and if not, why.
func statusOf(c voucher.Campaign, now time.Time) status {
	switch {
	case !c.Active:
		return status{"Đang tắt", "off"}
	case c.EndsAt != nil && !c.EndsAt.After(now):
		return status{"Đã kết thúc", "off"}
	case c.StartsAt.After(now):
		return status{"Chưa bắt đầu", "waiting"}
	case c.CodesLeft == 0:
		return status{"Hết mã", "warning"}
	default:
		return status{"Đang hiển thị", "live"}
	}
}

func (h *Handler) campaignList(w http.ResponseWriter, r *http.Request) {
	page, err := strconv.Atoi(r.URL.Query().Get("page"))
	if err != nil || page < 1 || page > 10_000 {
		page = 1
	}
	campaigns, more, err := h.vouchers.Campaigns(r.Context(), page, campaignsPerPage)
	if err != nil {
		h.internalError(w, r, err)
		return
	}
	data := struct {
		Campaigns      []campaignRow
		Previous, Next int // zero when there is no such page
	}{Previous: page - 1}
	if more {
		data.Next = page + 1
	}
	for _, c := range campaigns {
		data.Campaigns = append(data.Campaigns, campaignRow{c, statusOf(c, time.Now())})
	}
	h.render(w, r, http.StatusOK, "campaigns", "Chiến dịch", data)
}

// campaignForm holds the inputs as typed, so a rejected form keeps them.
type campaignForm struct {
	ID          string
	PartnerID   string
	Title       string
	Description string
	Category    string
	PointsPrice string
	Terms       string
	ValidDays   string
	ImageURL    string
	StartsAt    string
	EndsAt      string
	UnitCost    string
	UserLimit   string
}

type campaignData struct {
	Form        campaignForm
	Errors      map[string]string
	Saved       *campaignRow // nil for a campaign that does not exist yet
	Partners    []voucher.Partner
	Categories  []option
	ImportNote  string
	ImportError string
	Codes       string // submitted codes, shown again only when the import was rejected
	MaxCodes    int
}

func (h *Handler) newCampaign(w http.ResponseWriter, r *http.Request) {
	h.renderCampaign(w, r, http.StatusOK, campaignData{Form: campaignForm{
		ID: uuid.New().String(), PartnerID: r.URL.Query().Get("partner"),
		ValidDays: "30", UserLimit: "1", StartsAt: time.Now().In(h.location).Format(inputTime),
	}})
}

func (h *Handler) campaignPage(w http.ResponseWriter, r *http.Request) {
	campaign, ok := h.loadCampaign(w, r)
	if !ok {
		return
	}
	h.renderCampaign(w, r, http.StatusOK, campaignData{
		Form: h.formOf(campaign.Campaign), Saved: campaign, ImportNote: importNote(r.URL.Query()),
	})
}

func (h *Handler) createCampaign(w http.ResponseWriter, r *http.Request) {
	form, details, ok := h.readCampaign(w, r)
	if !ok {
		return
	}
	err := h.vouchers.CreateCampaign(r.Context(), form.ID, form.PartnerID, details)
	h.finishCampaign(w, r, form, nil, err, "created")
}

func (h *Handler) updateCampaign(w http.ResponseWriter, r *http.Request) {
	form, details, ok := h.readCampaign(w, r)
	if !ok {
		return
	}
	campaign, ok := h.loadCampaign(w, r)
	if !ok {
		return
	}
	form.ID, form.PartnerID = campaign.ID, campaign.PartnerID
	err := h.vouchers.UpdateCampaign(r.Context(), campaign.ID, details)
	h.finishCampaign(w, r, form, campaign, err, "saved")
}

func (h *Handler) finishCampaign(w http.ResponseWriter, r *http.Request, form campaignForm, saved *campaignRow, err error, notice string) {
	var invalid voucher.InvalidFieldsError
	switch {
	case errors.As(err, &invalid):
		h.renderCampaign(w, r, http.StatusUnprocessableEntity, campaignData{Form: form, Errors: messages(invalid), Saved: saved})
	case errors.Is(err, voucher.ErrNotFound):
		h.fail(w, r, http.StatusNotFound)
	case err != nil:
		h.internalError(w, r, err)
	default:
		http.Redirect(w, r, "/admin/campaigns/"+form.ID+"?notice="+notice, http.StatusSeeOther)
	}
}

func (h *Handler) setActive(w http.ResponseWriter, r *http.Request) {
	if !readForm(w, r) {
		h.fail(w, r, http.StatusBadRequest)
		return
	}
	id, notice := chi.URLParam(r, "id"), "deactivated"
	active := r.PostForm.Get("active") == "true"
	if active {
		notice = "activated"
	}
	err := h.vouchers.SetActive(r.Context(), id, active)
	switch {
	case errors.Is(err, voucher.ErrNotFound):
		h.fail(w, r, http.StatusNotFound)
	case err != nil:
		h.internalError(w, r, err)
	default:
		http.Redirect(w, r, "/admin/campaigns/"+id+"?notice="+notice, http.StatusSeeOther)
	}
}

// importCodes takes pasted codes, an uploaded text or CSV file, or both.
func (h *Handler) importCodes(w http.ResponseWriter, r *http.Request) {
	r.Body = http.MaxBytesReader(w, r.Body, maxImportSize)
	if err := r.ParseMultipartForm(maxImportSize); err != nil {
		h.fail(w, r, http.StatusBadRequest)
		return
	}
	pasted := r.PostForm.Get("codes")
	uploaded, err := readUpload(r)
	if err != nil {
		h.internalError(w, r, err)
		return
	}
	campaign, ok := h.loadCampaign(w, r)
	if !ok {
		return
	}
	reject := func(message string) {
		h.renderCampaign(w, r, http.StatusUnprocessableEntity, campaignData{
			Form: h.formOf(campaign.Campaign), Saved: campaign, ImportError: message, Codes: pasted,
		})
	}
	text := pasted
	if uploaded != "" {
		if strings.TrimSpace(pasted) != "" {
			reject("Chỉ dán mã hoặc chọn tệp, không dùng cả hai.")
			return
		}
		text = uploaded
	}

	result, err := h.vouchers.ImportCodes(r.Context(), campaign.ID, text)
	var invalid voucher.InvalidCodesError
	switch {
	case errors.As(err, &invalid):
		reject("Chưa nhập mã nào. Mỗi dòng chỉ được có một mã, tối đa 100 ký tự. Kiểm tra dòng " + lineList(invalid) + ".")
	case errors.Is(err, voucher.ErrNoCodes):
		reject("Dán mã hoặc chọn tệp trước khi nhập.")
	case errors.Is(err, voucher.ErrTooManyCodes):
		reject("Chưa nhập mã nào. Mỗi lần chỉ nhập tối đa " + formatCount(voucher.MaxCodesPerImport) + " mã.")
	case err != nil:
		h.internalError(w, r, err)
	default:
		query := url.Values{
			"added":      {strconv.Itoa(result.Added)},
			"duplicates": {strconv.Itoa(result.Duplicates)},
			"elsewhere":  {strconv.Itoa(result.Elsewhere)},
		}
		http.Redirect(w, r, "/admin/campaigns/"+campaign.ID+"?"+query.Encode(), http.StatusSeeOther)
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

type partnersData struct {
	Partners []voucher.Partner
	NewID    string
	Name     string
	Error    string
	EditID   string // the partner whose rename was rejected
}

func (h *Handler) partnerList(w http.ResponseWriter, r *http.Request) {
	h.renderPartners(w, r, http.StatusOK, partnersData{NewID: uuid.New().String()})
}

func (h *Handler) createPartner(w http.ResponseWriter, r *http.Request) {
	if !readForm(w, r) {
		h.fail(w, r, http.StatusBadRequest)
		return
	}
	id, name := r.PostForm.Get("id"), r.PostForm.Get("name")
	err := h.vouchers.CreatePartner(r.Context(), id, name)
	h.finishPartner(w, r, partnersData{NewID: id, Name: name}, err, "partner-created")
}

func (h *Handler) renamePartner(w http.ResponseWriter, r *http.Request) {
	if !readForm(w, r) {
		h.fail(w, r, http.StatusBadRequest)
		return
	}
	id, name := chi.URLParam(r, "id"), r.PostForm.Get("name")
	err := h.vouchers.RenamePartner(r.Context(), id, name)
	h.finishPartner(w, r, partnersData{NewID: uuid.New().String(), EditID: id, Name: name}, err, "partner-saved")
}

func (h *Handler) finishPartner(w http.ResponseWriter, r *http.Request, data partnersData, err error, notice string) {
	var invalid voucher.InvalidFieldsError
	switch {
	case errors.As(err, &invalid):
		data.Error = fieldErrors[voucher.FieldName]
		h.renderPartners(w, r, http.StatusUnprocessableEntity, data)
	case errors.Is(err, voucher.ErrPartnerExists):
		data.Error = "Đã có đối tác với tên này."
		h.renderPartners(w, r, http.StatusConflict, data)
	case errors.Is(err, voucher.ErrNotFound):
		h.fail(w, r, http.StatusNotFound)
	case err != nil:
		h.internalError(w, r, err)
	default:
		http.Redirect(w, r, "/admin/partners?notice="+notice, http.StatusSeeOther)
	}
}

func (h *Handler) renderPartners(w http.ResponseWriter, r *http.Request, code int, data partnersData) {
	partners, err := h.vouchers.Partners(r.Context())
	if err != nil {
		h.internalError(w, r, err)
		return
	}
	data.Partners = partners
	h.render(w, r, code, "partners", "Đối tác", data)
}

func (h *Handler) renderCampaign(w http.ResponseWriter, r *http.Request, code int, data campaignData) {
	title := "Chiến dịch mới"
	if data.Saved != nil {
		title = data.Saved.Title
	} else {
		partners, err := h.vouchers.Partners(r.Context())
		if err != nil {
			h.internalError(w, r, err)
			return
		}
		data.Partners = partners
	}
	data.Categories, data.MaxCodes = categories, voucher.MaxCodesPerImport
	h.render(w, r, code, "campaign", title, data)
}

// loadCampaign answers the request itself when it returns false.
func (h *Handler) loadCampaign(w http.ResponseWriter, r *http.Request) (*campaignRow, bool) {
	campaign, err := h.vouchers.Campaign(r.Context(), chi.URLParam(r, "id"))
	if errors.Is(err, voucher.ErrNotFound) {
		h.fail(w, r, http.StatusNotFound)
		return nil, false
	}
	if err != nil {
		h.internalError(w, r, err)
		return nil, false
	}
	return &campaignRow{campaign, statusOf(campaign, time.Now())}, true
}

// readCampaign parses the form. An input it cannot read becomes a value the service
// rejects, so the operator sees everything to fix at once.
func (h *Handler) readCampaign(w http.ResponseWriter, r *http.Request) (campaignForm, voucher.CampaignDetails, bool) {
	if !readForm(w, r) {
		h.fail(w, r, http.StatusBadRequest)
		return campaignForm{}, voucher.CampaignDetails{}, false
	}
	get := func(name voucher.Field) string { return strings.TrimSpace(r.PostForm.Get(string(name))) }
	form := campaignForm{
		ID: r.PostForm.Get("id"), PartnerID: get(voucher.FieldPartner), Title: get(voucher.FieldTitle),
		Description: get(voucher.FieldDescription), Category: get(voucher.FieldCategory),
		PointsPrice: get(voucher.FieldPointsPrice), Terms: get(voucher.FieldTerms), ValidDays: get(voucher.FieldValidDays),
		ImageURL: get(voucher.FieldImageURL), StartsAt: get(voucher.FieldStartsAt), EndsAt: get(voucher.FieldEndsAt),
		UnitCost: get(voucher.FieldUnitCost), UserLimit: get(voucher.FieldUserLimit),
	}
	details := voucher.CampaignDetails{
		Title: form.Title, Description: form.Description, Category: voucher.Category(form.Category), Terms: form.Terms,
		PointsPrice: parseNumber(form.PointsPrice), ValidDays: parseNumber(form.ValidDays),
	}
	if form.ImageURL != "" {
		details.ImageURL = &form.ImageURL
	}
	if form.UnitCost != "" {
		// Dots and commas group thousands, as operators often type them. An
		// unreadable cost becomes -1, which the service rejects.
		cost, err := strconv.ParseInt(strings.NewReplacer(".", "", ",", "", " ", "").Replace(form.UnitCost), 10, 64)
		if err != nil {
			cost = -1
		}
		details.UnitCostVND = &cost
	}
	if form.UserLimit != "" {
		// An unreadable limit becomes 0, which the service rejects.
		limit := parseNumber(form.UserLimit)
		details.UserLimit = &limit
	}
	details.StartsAt, _ = time.ParseInLocation(inputTime, form.StartsAt, h.location)
	if form.EndsAt != "" {
		// An unreadable date stays zero, which is never after the start.
		endsAt, _ := time.ParseInLocation(inputTime, form.EndsAt, h.location)
		details.EndsAt = &endsAt
	}
	return form, details, true
}

func parseNumber(text string) int32 {
	value, err := strconv.ParseInt(text, 10, 32)
	if err != nil {
		return 0
	}
	return int32(value)
}

func (h *Handler) formOf(c voucher.Campaign) campaignForm {
	form := campaignForm{
		ID: c.ID, PartnerID: c.PartnerID, Title: c.Title, Description: c.Description, Category: string(c.Category),
		PointsPrice: strconv.Itoa(int(c.PointsPrice)), Terms: c.Terms, ValidDays: strconv.Itoa(int(c.ValidDays)),
		StartsAt: c.StartsAt.In(h.location).Format(inputTime),
	}
	if c.ImageURL != nil {
		form.ImageURL = *c.ImageURL
	}
	if c.EndsAt != nil {
		form.EndsAt = c.EndsAt.In(h.location).Format(inputTime)
	}
	if c.UnitCostVND != nil {
		form.UnitCost = strconv.FormatInt(*c.UnitCostVND, 10)
	}
	if c.UserLimit != nil {
		form.UserLimit = strconv.Itoa(int(*c.UserLimit))
	}
	return form
}

func messages(invalid voucher.InvalidFieldsError) map[string]string {
	result := make(map[string]string, len(invalid))
	for _, field := range invalid {
		result[string(field)] = fieldErrors[field]
	}
	return result
}

// importNote describes a finished import from the counts in its redirect.
func importNote(query url.Values) string {
	if !query.Has("added") {
		return ""
	}
	count := func(name string) int { return int(parseNumber(query.Get(name))) }
	note := fmt.Sprintf("Đã thêm %s mã.", formatCount(count("added")))
	if skipped := count("duplicates"); skipped > 0 {
		note += fmt.Sprintf(" Bỏ qua %s mã trùng.", formatCount(skipped))
	}
	if skipped := count("elsewhere"); skipped > 0 {
		note += fmt.Sprintf(" Bỏ qua %s mã đã có trong chiến dịch khác của đối tác này.", formatCount(skipped))
	}
	return note
}

// lineList names the first lines to fix.
func lineList(lines []int) string {
	const limit = 10
	var names []string
	for _, line := range lines[:min(len(lines), limit)] {
		names = append(names, strconv.Itoa(line))
	}
	text := strings.Join(names, ", ")
	if len(lines) > limit {
		text += fmt.Sprintf(" và %d dòng khác", len(lines)-limit)
	}
	return text
}

// formatCount groups digits the Vietnamese way: 1.000.
func formatCount(value int) string {
	text := strconv.Itoa(value)
	for i := len(text) - 3; i > 0; i -= 3 {
		text = text[:i] + "." + text[i:]
	}
	return text
}
