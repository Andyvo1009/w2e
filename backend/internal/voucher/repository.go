package voucher

import (
	"context"
	"errors"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

// selectVisible reads the vouchers users can see, with how often the user in $1
// redeemed each of them and the steps they walked for those that require it. Steps need
// no end day, because a voucher is only visible until its campaign ends.
const selectVisible = `
	SELECT v.id::text, p.name, v.title, v.description, v.category, v.points_price,
		v.terms, v.valid_days, v.image_url, v.ends_at,
		EXISTS (SELECT 1 FROM voucher_codes c WHERE c.campaign_id = v.id AND c.assigned_at IS NULL),
		v.limit_per_user,
		(SELECT COUNT(*) FROM voucher_redemptions r JOIN voucher_codes c ON c.id = r.code_id
			WHERE r.user_id = $1 AND c.campaign_id = v.id),
		v.required_steps, (v.starts_at AT TIME ZONE 'Asia/Ho_Chi_Minh')::date,
		CASE WHEN v.required_steps IS NOT NULL THEN (
			SELECT COALESCE(SUM(s.steps), 0) FROM accepted_daily_steps s
			WHERE s.user_id = $1 AND s.day >= (v.starts_at AT TIME ZONE 'Asia/Ho_Chi_Minh')::date
		) END
	FROM voucher_campaigns v
	JOIN partners p ON p.id = v.partner_id
	WHERE v.active AND v.starts_at <= NOW() AND (v.ends_at IS NULL OR v.ends_at > NOW())
`

type PostgresRepo struct {
	db *pgxpool.Pool
}

func NewPostgresRepo(db *pgxpool.Pool) *PostgresRepo {
	return &PostgresRepo{db: db}
}

// List returns up to limit visible vouchers after the given position, cheapest
// first. An empty category matches all of them.
func (r *PostgresRepo) List(ctx context.Context, userID string, category Category, after *Position, limit int) ([]Voucher, error) {
	var price *int32
	var id *string
	if after != nil {
		price, id = &after.PointsPrice, &after.ID
	}
	rows, err := r.db.Query(ctx, selectVisible+`
		AND ($2 = '' OR v.category = $2)
		AND ($3::integer IS NULL OR (v.points_price, v.id) > ($3, $4::uuid))
		ORDER BY v.points_price, v.id
		LIMIT $5
	`, userID, string(category), price, id, limit)
	if err != nil {
		return nil, err
	}
	return pgx.CollectRows(rows, pgx.RowToStructByPos[Voucher])
}

func (r *PostgresRepo) Get(ctx context.Context, userID, id string) (Voucher, error) {
	rows, err := r.db.Query(ctx, selectVisible+" AND v.id = $2", userID, id)
	if err != nil {
		return Voucher{}, err
	}
	voucher, err := pgx.CollectExactlyOneRow(rows, pgx.RowToStructByPos[Voucher])
	if errors.Is(err, pgx.ErrNoRows) {
		return Voucher{}, ErrNotFound
	}
	return voucher, err
}
