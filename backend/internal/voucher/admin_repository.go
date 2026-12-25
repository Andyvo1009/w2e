package voucher

import (
	"context"
	"errors"
	"fmt"

	"github.com/jackc/pgx/v5"
)

const selectCampaigns = `
	SELECT v.id::text, v.partner_id::text, p.name, v.title, v.description, v.category, v.points_price,
		v.terms, v.valid_days, v.image_url, v.starts_at, v.ends_at, v.unit_cost_vnd, v.limit_per_user, v.required_steps, v.active, stock.unassigned, stock.assigned
	FROM voucher_campaigns v
	JOIN partners p ON p.id = v.partner_id
	CROSS JOIN LATERAL (
		SELECT COUNT(*) FILTER (WHERE assigned_at IS NULL) AS unassigned, COUNT(assigned_at) AS assigned
		FROM voucher_codes WHERE campaign_id = v.id
	) stock
`

func scanCampaign(row pgx.CollectableRow) (Campaign, error) {
	var c Campaign
	err := row.Scan(&c.ID, &c.PartnerID, &c.Partner, &c.Title, &c.Description, &c.Category, &c.PointsPrice,
		&c.Terms, &c.ValidDays, &c.ImageURL, &c.StartsAt, &c.EndsAt, &c.UnitCostVND, &c.UserLimit, &c.RequiredSteps, &c.Active, &c.CodesLeft, &c.CodesAssigned)
	return c, err
}

func (r *PostgresRepo) partners(ctx context.Context) ([]Partner, error) {
	rows, err := r.db.Query(ctx, `
		SELECT p.id::text, p.name, (SELECT COUNT(*) FROM voucher_campaigns v WHERE v.partner_id = p.id)
		FROM partners p ORDER BY lower(p.name), p.id
	`)
	if err != nil {
		return nil, err
	}
	return pgx.CollectRows(rows, pgx.RowToStructByPos[Partner])
}

// savePartner creates or renames a partner. The table lock makes concurrent saves
// check for the name one after the other; readers and redemptions do not wait.
func (r *PostgresRepo) savePartner(ctx context.Context, id, name string, create bool) error {
	return pgx.BeginFunc(ctx, r.db, func(tx pgx.Tx) error {
		if _, err := tx.Exec(ctx, "LOCK TABLE partners IN SHARE ROW EXCLUSIVE MODE"); err != nil {
			return err
		}
		var taken bool
		err := tx.QueryRow(ctx, "SELECT EXISTS (SELECT 1 FROM partners WHERE lower(name) = lower($2) AND id <> $1)", id, name).Scan(&taken)
		if err != nil {
			return err
		}
		if taken {
			return ErrPartnerExists
		}
		if create {
			_, err := tx.Exec(ctx, "INSERT INTO partners (id, name) VALUES ($1, $2) ON CONFLICT (id) DO NOTHING", id, name)
			return err
		}
		tag, err := tx.Exec(ctx, "UPDATE partners SET name = $2 WHERE id = $1", id, name)
		if err == nil && tag.RowsAffected() == 0 {
			return ErrNotFound
		}
		return err
	})
}

func (r *PostgresRepo) campaigns(ctx context.Context, offset, limit int) ([]Campaign, error) {
	rows, err := r.db.Query(ctx, selectCampaigns+" ORDER BY v.created_at DESC, v.id LIMIT $1 OFFSET $2", limit, offset)
	if err != nil {
		return nil, err
	}
	return pgx.CollectRows(rows, scanCampaign)
}

func (r *PostgresRepo) campaign(ctx context.Context, id string) (Campaign, error) {
	rows, err := r.db.Query(ctx, selectCampaigns+" WHERE v.id = $1", id)
	if err != nil {
		return Campaign{}, err
	}
	campaign, err := pgx.CollectExactlyOneRow(rows, scanCampaign)
	if errors.Is(err, pgx.ErrNoRows) {
		return Campaign{}, ErrNotFound
	}
	return campaign, err
}

func (r *PostgresRepo) createCampaign(ctx context.Context, id, partnerID string, d CampaignDetails) error {
	tag, err := r.db.Exec(ctx, `
		INSERT INTO voucher_campaigns
			(id, partner_id, title, description, category, points_price, terms, valid_days, image_url, starts_at, ends_at, unit_cost_vnd, limit_per_user, required_steps)
		SELECT $1, p.id, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14 FROM partners p WHERE p.id = $2
		ON CONFLICT (id) DO NOTHING
	`, id, partnerID, d.Title, d.Description, string(d.Category), d.PointsPrice, d.Terms, d.ValidDays, d.ImageURL, d.StartsAt, d.EndsAt, d.UnitCostVND, d.UserLimit, d.RequiredSteps)
	if err != nil || tag.RowsAffected() == 1 {
		return err
	}
	// Nothing was inserted: this is a repeated request, or the partner does not exist.
	if _, err := r.campaign(ctx, id); errors.Is(err, ErrNotFound) {
		return InvalidFieldsError{FieldPartner}
	} else {
		return err
	}
}

// updateCampaign waits for redemptions in progress, which hold a shared lock on the row.
func (r *PostgresRepo) updateCampaign(ctx context.Context, id string, d CampaignDetails) error {
	return r.changeCampaign(ctx, `
		UPDATE voucher_campaigns SET title = $2, description = $3, category = $4, points_price = $5,
			terms = $6, valid_days = $7, image_url = $8, starts_at = $9, ends_at = $10, unit_cost_vnd = $11, limit_per_user = $12,
			required_steps = $13
		WHERE id = $1
	`, id, d.Title, d.Description, string(d.Category), d.PointsPrice, d.Terms, d.ValidDays, d.ImageURL, d.StartsAt, d.EndsAt, d.UnitCostVND, d.UserLimit, d.RequiredSteps)
}

func (r *PostgresRepo) setActive(ctx context.Context, id string, active bool) error {
	return r.changeCampaign(ctx, "UPDATE voucher_campaigns SET active = $2 WHERE id = $1", id, active)
}

func (r *PostgresRepo) changeCampaign(ctx context.Context, query string, args ...any) error {
	tag, err := r.db.Exec(ctx, query, args...)
	if err == nil && tag.RowsAffected() == 0 {
		return ErrNotFound
	}
	return err
}

// importCodes locks the partner, so two imports cannot give the same code to two of
// its campaigns. Redemptions do not wait for this lock.
func (r *PostgresRepo) importCodes(ctx context.Context, campaignID string, codes []string) (ImportResult, error) {
	var result ImportResult
	err := pgx.BeginFunc(ctx, r.db, func(tx pgx.Tx) error {
		var partnerID string
		err := tx.QueryRow(ctx, `
			SELECT p.id::text FROM partners p JOIN voucher_campaigns v ON v.partner_id = p.id
			WHERE v.id = $1 FOR NO KEY UPDATE OF p
		`, campaignID).Scan(&partnerID)
		if errors.Is(err, pgx.ErrNoRows) {
			return ErrNotFound
		}
		if err != nil {
			return fmt.Errorf("lock partner: %w", err)
		}
		err = tx.QueryRow(ctx, `
			WITH submitted AS (
				SELECT DISTINCT code FROM unnest($3::text[]) AS s(code)
			), elsewhere AS (
				SELECT DISTINCT c.code FROM voucher_codes c
				JOIN voucher_campaigns v ON v.id = c.campaign_id
				JOIN submitted s ON s.code = c.code
				WHERE v.partner_id = $2 AND v.id <> $1
			), added AS (
				INSERT INTO voucher_codes (campaign_id, code)
				SELECT $1, code FROM submitted WHERE code NOT IN (SELECT code FROM elsewhere)
				ON CONFLICT (campaign_id, code) DO NOTHING
				RETURNING 1
			)
			SELECT (SELECT COUNT(*) FROM added), (SELECT COUNT(*) FROM elsewhere)
		`, campaignID, partnerID, codes).Scan(&result.Added, &result.Elsewhere)
		if err != nil {
			// Database errors can quote the failing row, so leave the detail out.
			return errors.New("insert voucher codes failed")
		}
		result.Duplicates = len(codes) - result.Added - result.Elsewhere
		return nil
	})
	if err != nil {
		return ImportResult{}, err
	}
	return result, nil
}
