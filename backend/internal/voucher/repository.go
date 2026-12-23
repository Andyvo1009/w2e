package voucher

import (
	"context"
	"errors"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

const selectVisible = `
	SELECT v.id::text, p.name, v.title, v.description, v.category, v.points_price,
		v.terms, v.valid_days, v.image_url, v.ends_at,
		EXISTS (SELECT 1 FROM voucher_codes c WHERE c.campaign_id = v.id AND c.assigned_at IS NULL)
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
func (r *PostgresRepo) List(ctx context.Context, category Category, after *Position, limit int) ([]Voucher, error) {
	var price *int32
	var id *string
	if after != nil {
		price, id = &after.PointsPrice, &after.ID
	}
	rows, err := r.db.Query(ctx, selectVisible+`
		AND ($1 = '' OR v.category = $1)
		AND ($2::integer IS NULL OR (v.points_price, v.id) > ($2, $3::uuid))
		ORDER BY v.points_price, v.id
		LIMIT $4
	`, string(category), price, id, limit)
	if err != nil {
		return nil, err
	}
	return pgx.CollectRows(rows, pgx.RowToStructByPos[Voucher])
}

func (r *PostgresRepo) Get(ctx context.Context, id string) (Voucher, error) {
	rows, err := r.db.Query(ctx, selectVisible+" AND v.id = $1", id)
	if err != nil {
		return Voucher{}, err
	}
	voucher, err := pgx.CollectExactlyOneRow(rows, pgx.RowToStructByPos[Voucher])
	if errors.Is(err, pgx.ErrNoRows) {
		return Voucher{}, ErrNotFound
	}
	return voucher, err
}
