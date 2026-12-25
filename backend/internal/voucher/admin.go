package voucher

import (
	"context"
	"errors"
	"net/url"
	"strings"
	"time"
	"unicode"
	"unicode/utf8"
)

const (
	MaxCodesPerImport = 10_000
	maxCodeLength     = 100
	maxPointsPrice    = 1_000_000
	maxValidDays      = 3650
	maxUnitCostVND    = 100_000_000
	maxUserLimit      = 1000
	maxRequiredSteps  = 10_000_000
)

var (
	// ErrPartnerExists means another partner already has the name.
	ErrPartnerExists = errors.New("partner name already used")
	ErrNoCodes       = errors.New("no voucher codes to import")
	ErrTooManyCodes  = errors.New("too many voucher codes in one import")
)

// Field names a campaign or partner input that operators can fill in.
type Field string

const (
	FieldName        Field = "name"
	FieldPartner     Field = "partner_id"
	FieldTitle       Field = "title"
	FieldDescription Field = "description"
	FieldCategory    Field = "category"
	FieldPointsPrice Field = "points_price"
	FieldTerms       Field = "terms"
	FieldValidDays   Field = "valid_days"
	FieldImageURL    Field = "image_url"
	FieldStartsAt    Field = "starts_at"
	FieldEndsAt      Field = "ends_at"
	FieldUnitCost    Field = "unit_cost_vnd"
	FieldUserLimit   Field = "limit_per_user"
	FieldSteps       Field = "required_steps"
)

// InvalidFieldsError lists the inputs that were not accepted. Nothing was saved.
type InvalidFieldsError []Field

func (e InvalidFieldsError) Error() string { return "invalid voucher fields" }

// InvalidCodesError lists the lines of an import that are not a single code. It
// holds line numbers only, because voucher codes must never reach a log.
type InvalidCodesError []int

func (e InvalidCodesError) Error() string { return "invalid voucher codes" }

type Partner struct {
	ID        string
	Name      string
	Campaigns int
}

// CampaignDetails are the parts of a campaign that operators can edit.
type CampaignDetails struct {
	Title       string
	Description string
	Category    Category
	PointsPrice int32
	Terms       string
	ValidDays   int32
	ImageURL    *string
	StartsAt    time.Time
	EndsAt      *time.Time
	// UnitCostVND is what the pilot pays for each redeemed code; nil when unknown.
	UnitCostVND *int64
	// UserLimit is how many times one user can redeem the campaign; nil when unlimited.
	UserLimit *int32
	// RequiredSteps must be walked from the campaign's first day before redeeming, on top
	// of the price; nil when only points are needed.
	RequiredSteps *int32
}

// Campaign is a campaign as operators see it, whether or not users can.
type Campaign struct {
	ID        string
	PartnerID string
	Partner   string
	CampaignDetails
	Active        bool
	CodesLeft     int
	CodesAssigned int
}

// ImportResult counts what happened to the codes in one import.
type ImportResult struct {
	Added      int
	Duplicates int // repeated in the import or already in this campaign
	Elsewhere  int // already in another campaign of the same partner
}

func (s *Service) Partners(ctx context.Context) ([]Partner, error) {
	return s.repo.partners(ctx)
}

// CreatePartner saves a partner under an ID chosen by the caller, so sending the
// same request again does not create a second one.
func (s *Service) CreatePartner(ctx context.Context, id, name string) error {
	if !uuidPattern.MatchString(id) {
		return ErrNotFound
	}
	name, ok := cleanLine(name, 100)
	if !ok {
		return InvalidFieldsError{FieldName}
	}
	return s.repo.savePartner(ctx, id, name, true)
}

func (s *Service) RenamePartner(ctx context.Context, id, name string) error {
	if !uuidPattern.MatchString(id) {
		return ErrNotFound
	}
	name, ok := cleanLine(name, 100)
	if !ok {
		return InvalidFieldsError{FieldName}
	}
	return s.repo.savePartner(ctx, id, name, false)
}

// Campaigns returns one page of campaigns, newest first, and whether more follow.
// Pages start at 1.
func (s *Service) Campaigns(ctx context.Context, page, limit int) (campaigns []Campaign, more bool, err error) {
	campaigns, err = s.repo.campaigns(ctx, (page-1)*limit, limit+1)
	if err != nil {
		return nil, false, err
	}
	if len(campaigns) > limit {
		return campaigns[:limit], true, nil
	}
	return campaigns, false, nil
}

// Campaign returns ErrNotFound when no campaign has the ID.
func (s *Service) Campaign(ctx context.Context, id string) (Campaign, error) {
	if !uuidPattern.MatchString(id) {
		return Campaign{}, ErrNotFound
	}
	return s.repo.campaign(ctx, id)
}

// CreateCampaign saves a campaign that users cannot see until it is activated.
// Sending the same ID again does not create a second one.
func (s *Service) CreateCampaign(ctx context.Context, id, partnerID string, details CampaignDetails) error {
	if !uuidPattern.MatchString(id) {
		return ErrNotFound
	}
	invalid := details.clean()
	if !uuidPattern.MatchString(partnerID) {
		invalid = append(invalid, FieldPartner)
	}
	if len(invalid) > 0 {
		return invalid
	}
	return s.repo.createCampaign(ctx, id, partnerID, details)
}

// UpdateCampaign applies to redemptions from then on. Codes that users already hold
// keep the price they paid and their expiry date, even when a user holds more of them
// than a lowered limit allows. A campaign's partner never changes, because its codes
// belong to that partner.
func (s *Service) UpdateCampaign(ctx context.Context, id string, details CampaignDetails) error {
	if !uuidPattern.MatchString(id) {
		return ErrNotFound
	}
	if invalid := details.clean(); len(invalid) > 0 {
		return invalid
	}
	return s.repo.updateCampaign(ctx, id, details)
}

// SetActive shows or hides a campaign. Codes that users already hold are unaffected.
func (s *Service) SetActive(ctx context.Context, id string, active bool) error {
	if !uuidPattern.MatchString(id) {
		return ErrNotFound
	}
	return s.repo.setActive(ctx, id, active)
}

// ImportCodes adds one code per line of text to a campaign. A line that is not a
// single code rejects the whole import. Codes the partner already has are skipped,
// so an import can be sent again.
func (s *Service) ImportCodes(ctx context.Context, id, text string) (ImportResult, error) {
	if !uuidPattern.MatchString(id) {
		return ImportResult{}, ErrNotFound
	}
	codes, err := parseCodes(text)
	if err != nil {
		return ImportResult{}, err
	}
	return s.repo.importCodes(ctx, id, codes)
}

// clean trims the text fields and returns the fields that are not acceptable.
func (d *CampaignDetails) clean() (invalid InvalidFieldsError) {
	check := func(field Field, ok bool) {
		if !ok {
			invalid = append(invalid, field)
		}
	}
	var ok bool
	d.Title, ok = cleanLine(d.Title, 100)
	check(FieldTitle, ok)
	d.Description = cleanText(d.Description)
	check(FieldDescription, validText(d.Description, 500))
	check(FieldCategory, d.Category.valid())
	check(FieldPointsPrice, d.PointsPrice >= 1 && d.PointsPrice <= maxPointsPrice)
	d.Terms = cleanText(d.Terms)
	check(FieldTerms, d.Terms != "" && validText(d.Terms, 2000))
	check(FieldValidDays, d.ValidDays >= 1 && d.ValidDays <= maxValidDays)
	check(FieldImageURL, d.ImageURL == nil || validImageURL(*d.ImageURL))
	check(FieldStartsAt, !d.StartsAt.IsZero())
	check(FieldEndsAt, d.EndsAt == nil || d.EndsAt.After(d.StartsAt))
	check(FieldUnitCost, d.UnitCostVND == nil || (*d.UnitCostVND >= 0 && *d.UnitCostVND <= maxUnitCostVND))
	check(FieldUserLimit, d.UserLimit == nil || (*d.UserLimit >= 1 && *d.UserLimit <= maxUserLimit))
	check(FieldSteps, d.RequiredSteps == nil || (*d.RequiredSteps >= 1 && *d.RequiredSteps <= maxRequiredSteps))
	return invalid
}

// cleanLine trims a required single-line text.
func cleanLine(text string, limit int) (string, bool) {
	text = strings.TrimSpace(text)
	return text, text != "" && validText(text, limit) && !strings.ContainsFunc(text, unicode.IsControl)
}

// cleanText trims a text and undoes the CRLF line breaks that browsers send.
func cleanText(text string) string {
	return strings.TrimSpace(strings.ReplaceAll(text, "\r\n", "\n"))
}

func validText(text string, limit int) bool {
	return utf8.ValidString(text) && !strings.ContainsRune(text, 0) && utf8.RuneCountInString(text) <= limit
}

func validImageURL(value string) bool {
	parsed, err := url.Parse(value)
	return err == nil && strings.HasPrefix(value, "https://") && parsed.Host != "" && validText(value, 500)
}

// parseCodes reads one code per line and skips blank lines. Separators inside a line
// mean the text is a table with more than one column, so the line is not accepted.
func parseCodes(text string) ([]string, error) {
	text = strings.TrimPrefix(text, "\ufeff") // added by spreadsheet exports
	var codes []string
	var invalid InvalidCodesError
	number := 0
	for line := range strings.Lines(text) {
		number++
		code := strings.TrimSpace(line)
		if code == "" {
			continue
		}
		if !validText(code, maxCodeLength) || strings.ContainsAny(code, ",;\"") || strings.ContainsFunc(code, unicode.IsControl) {
			invalid = append(invalid, number)
			continue
		}
		codes = append(codes, code)
	}
	switch {
	case len(invalid) > 0:
		return nil, invalid
	case len(codes) == 0:
		return nil, ErrNoCodes
	case len(codes) > MaxCodesPerImport:
		return nil, ErrTooManyCodes
	}
	return codes, nil
}
