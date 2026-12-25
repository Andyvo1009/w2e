package voucher

import (
	"context"
	"strings"
	"sync"
	"testing"
	"time"
	"uuid"

	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestParseCodes(t *testing.T) {
	tests := []struct {
		name, text string
		codes      []string
		err        error
	}{
		{"lines and blanks", "A-1\r\n\r\n  B 2 \nC3", []string{"A-1", "B 2", "C3"}, nil},
		{"byte order mark", "\ufeffA1\n", []string{"A1"}, nil},
		{"empty", " \n\n", nil, ErrNoCodes},
		{"extra columns", "A1\n\nB1,10\nC1;x\nD1\tx\n\"E1\"", nil, InvalidCodesError{3, 4, 5, 6}},
		{"too long", strings.Repeat("x", 101), nil, InvalidCodesError{1}},
		{"not text", "\xff\xfe", nil, InvalidCodesError{1}},
		{"too many", strings.Repeat("A\n", MaxCodesPerImport+1), nil, ErrTooManyCodes},
	}
	for _, test := range tests {
		t.Run(test.name, func(t *testing.T) {
			codes, err := parseCodes(test.text)
			assert.Equal(t, test.codes, codes)
			assert.Equal(t, test.err, err)
		})
	}
}

func validDetails() CampaignDetails {
	return CampaignDetails{
		Title: "Giảm 30.000đ", Category: CategoryCoffee, PointsPrice: 1000, Terms: "Một đồ uống mỗi hóa đơn.",
		ValidDays: 30, StartsAt: time.Now().Add(-time.Hour).Truncate(time.Second),
	}
}

func TestCampaignDetailsValidation(t *testing.T) {
	text := func(value string) *string { return &value }
	tests := []struct {
		name   string
		change func(*CampaignDetails)
		want   InvalidFieldsError
	}{
		{"valid", func(*CampaignDetails) {}, nil},
		{"limits", func(d *CampaignDetails) {
			d.Title, d.PointsPrice, d.ValidDays = strings.Repeat("ề", 100), 1_000_000, 3650
			d.UserLimit = new(int32(1000))
			d.ImageURL = text("https://example.com/a.jpg")
		}, nil},
		{"blank title", func(d *CampaignDetails) { d.Title = " " }, InvalidFieldsError{FieldTitle}},
		{"title with a line break", func(d *CampaignDetails) { d.Title = "a\nb" }, InvalidFieldsError{FieldTitle}},
		{"unknown category", func(d *CampaignDetails) { d.Category = "cash" }, InvalidFieldsError{FieldCategory}},
		{"free", func(d *CampaignDetails) { d.PointsPrice = 0 }, InvalidFieldsError{FieldPointsPrice}},
		{"insecure image", func(d *CampaignDetails) { d.ImageURL = text("http://example.com/a.jpg") }, InvalidFieldsError{FieldImageURL}},
		{"ends at its start", func(d *CampaignDetails) { d.EndsAt = &d.StartsAt }, InvalidFieldsError{FieldEndsAt}},
		{"no redemptions per user", func(d *CampaignDetails) { d.UserLimit = new(int32(0)) }, InvalidFieldsError{FieldUserLimit}},
		{"too many redemptions per user", func(d *CampaignDetails) { d.UserLimit = new(int32(1001)) }, InvalidFieldsError{FieldUserLimit}},
		{"no required steps", func(d *CampaignDetails) { d.RequiredSteps = new(int32(0)) }, InvalidFieldsError{FieldSteps}},
		{"empty", func(d *CampaignDetails) { *d = CampaignDetails{} },
			InvalidFieldsError{FieldTitle, FieldCategory, FieldPointsPrice, FieldTerms, FieldValidDays, FieldStartsAt}},
	}
	for _, test := range tests {
		t.Run(test.name, func(t *testing.T) {
			details := validDetails()
			test.change(&details)
			assert.Equal(t, test.want, details.clean())
		})
	}
}

func adminService(pool *pgxpool.Pool) *Service { return NewService(NewPostgresRepo(pool), nil) }

func TestPartnerNamesAreUnique(t *testing.T) {
	ctx := t.Context()
	pool := testPool(t)
	service := adminService(pool)
	name := "Quán " + uuid.New().String()
	ids := make([]string, 8)
	errs := make([]error, len(ids))
	var wg sync.WaitGroup
	for i := range ids {
		ids[i] = uuid.New().String()
		wg.Go(func() { errs[i] = service.CreatePartner(ctx, ids[i], name) })
	}
	wg.Wait()
	winner := ""
	for i, err := range errs {
		if err == nil {
			require.Empty(t, winner, "one name should be saved once")
			winner = ids[i]
		} else {
			assert.ErrorIs(t, err, ErrPartnerExists)
		}
	}
	require.NotEmpty(t, winner)
	t.Cleanup(func() {
		_, err := pool.Exec(context.Background(), "DELETE FROM partners WHERE id = $1", winner)
		assert.NoError(t, err)
	})

	assert.NoError(t, service.CreatePartner(ctx, winner, name), "a repeated request should succeed")
	assert.ErrorIs(t, service.CreatePartner(ctx, uuid.New().String(), strings.ToUpper(name)), ErrPartnerExists)
	assert.NoError(t, service.RenamePartner(ctx, winner, name+" 2"))
	assert.ErrorIs(t, service.RenamePartner(ctx, uuid.New().String(), name+" 3"), ErrNotFound)
	assert.ErrorIs(t, service.RenamePartner(ctx, "x", name), ErrNotFound)
	assert.Equal(t, InvalidFieldsError{FieldName}, service.RenamePartner(ctx, winner, " "))
}

func TestCampaignLifecycle(t *testing.T) {
	ctx := t.Context()
	pool := testPool(t)
	service := adminService(pool)
	partnerID, id := createPartner(t, pool), uuid.New().String()
	walker := createWalker(t, pool, 0)
	details := validDetails()

	assert.Equal(t, InvalidFieldsError{FieldPartner}, service.CreateCampaign(ctx, id, "", details))
	assert.Equal(t, InvalidFieldsError{FieldPartner}, service.CreateCampaign(ctx, id, uuid.New().String(), details))
	require.NoError(t, service.CreateCampaign(ctx, id, partnerID, details))
	require.NoError(t, service.CreateCampaign(ctx, id, partnerID, details), "a repeated request should succeed")
	partners, err := service.Partners(ctx)
	require.NoError(t, err)
	assert.Contains(t, partners, Partner{ID: partnerID, Name: "Test partner", Campaigns: 1})

	campaign, err := service.Campaign(ctx, id)
	require.NoError(t, err)
	assert.False(t, campaign.Active)
	_, err = service.Get(ctx, walker, id)
	assert.ErrorIs(t, err, ErrNotFound, "users should not see a new campaign")

	require.NoError(t, service.SetActive(ctx, id, true))
	endsAt := time.Now().Add(time.Hour).Truncate(time.Second)
	details.PointsPrice, details.EndsAt, details.RequiredSteps = 1200, &endsAt, new(int32(5000))
	require.NoError(t, service.UpdateCampaign(ctx, id, details))
	visible, err := service.Get(ctx, walker, id)
	require.NoError(t, err)
	assert.EqualValues(t, 1200, visible.PointsPrice)
	assert.True(t, endsAt.Equal(*visible.EndsAt))
	assert.False(t, visible.Available)
	assert.EqualValues(t, 5000, *visible.RequiredSteps)
	campaign, err = service.Campaign(ctx, id)
	require.NoError(t, err)
	assert.Equal(t, details.RequiredSteps, campaign.RequiredSteps)

	details.Title = ""
	assert.Equal(t, InvalidFieldsError{FieldTitle}, service.UpdateCampaign(ctx, id, details))
	require.NoError(t, service.SetActive(ctx, id, false))
	_, err = service.Get(ctx, walker, id)
	assert.ErrorIs(t, err, ErrNotFound, "a deactivated campaign should disappear")

	for _, missing := range []string{uuid.New().String(), "x"} {
		assert.ErrorIs(t, service.SetActive(ctx, missing, true), ErrNotFound)
		assert.ErrorIs(t, service.UpdateCampaign(ctx, missing, validDetails()), ErrNotFound)
		_, err = service.ImportCodes(ctx, missing, "A")
		assert.ErrorIs(t, err, ErrNotFound)
	}

	createCampaign(t, pool, partnerID, campaignFixture())
	page, more, err := service.Campaigns(ctx, 1, 1)
	require.NoError(t, err)
	assert.Len(t, page, 1)
	assert.True(t, more)
}

func campaignFixture() campaign { return campaign{category: CategoryFood, price: 500} }

func TestImportCodes(t *testing.T) {
	ctx := t.Context()
	pool := testPool(t)
	service := adminService(pool)
	partnerID, otherPartner := createPartner(t, pool), createPartner(t, pool)
	first := createCampaign(t, pool, partnerID, campaignFixture())
	second := createCampaign(t, pool, partnerID, campaignFixture())
	elsewhere := createCampaign(t, pool, otherPartner, campaignFixture())
	load := func(id, text string) ImportResult {
		t.Helper()
		result, err := service.ImportCodes(ctx, id, text)
		require.NoError(t, err)
		return result
	}

	assert.Equal(t, ImportResult{Added: 2, Duplicates: 1}, load(first, "A\nB\nA"))
	assert.Equal(t, ImportResult{Duplicates: 2}, load(first, "A\nB"), "a repeated import should add nothing")
	assert.Equal(t, ImportResult{Added: 1, Duplicates: 1, Elsewhere: 1}, load(second, "A\nA\nC"))
	assert.Equal(t, ImportResult{Added: 1}, load(elsewhere, "A"), "partners issue codes independently")

	_, err := service.ImportCodes(ctx, first, "D\nE,1")
	assert.Equal(t, InvalidCodesError{2}, err)
	_, err = pool.Exec(ctx, "UPDATE voucher_codes SET assigned_at = NOW() WHERE campaign_id = $1 AND code = 'A'", first)
	require.NoError(t, err)
	assert.Equal(t, ImportResult{Duplicates: 1}, load(first, "A"), "a redeemed code should not come back")
	campaign, err := service.Campaign(ctx, first)
	require.NoError(t, err)
	assert.Equal(t, 1, campaign.CodesLeft, "a rejected import should save nothing")
	assert.Equal(t, 1, campaign.CodesAssigned)
}

func TestConcurrentImportsShareNoCodes(t *testing.T) {
	pool := testPool(t)
	service := adminService(pool)
	partnerID := createPartner(t, pool)
	var codes strings.Builder
	for range 200 {
		codes.WriteString(uuid.New().String() + "\n")
	}
	var added [6]int
	var wg sync.WaitGroup
	for i := range added {
		id := createCampaign(t, pool, partnerID, campaignFixture())
		wg.Go(func() {
			result, err := service.ImportCodes(t.Context(), id, codes.String())
			assert.NoError(t, err)
			added[i] = result.Added
		})
	}
	wg.Wait()
	total := 0
	for _, count := range added {
		total += count
	}
	assert.Equal(t, 200, total, "each code should belong to one campaign")
}
