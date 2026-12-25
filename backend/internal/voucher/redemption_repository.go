package voucher

import (
	"context"
	"errors"
	"time"

	"github.com/jackc/pgx/v5"
)

func (r *PostgresRepo) Begin(ctx context.Context) (pgx.Tx, error) {
	return r.db.Begin(ctx)
}

func (r *PostgresRepo) redemption(ctx context.Context, tx pgx.Tx, userID, key string) (Redemption, bool, error) {
	var redemption Redemption
	err := tx.QueryRow(ctx, `
		SELECT r.id::text, c.campaign_id::text, c.code, r.points_price, r.redeemed_at, r.expires_at
		FROM voucher_redemptions r JOIN voucher_codes c ON c.id = r.code_id
		WHERE r.user_id = $1 AND r.idempotency_key = $2
	`, userID, key).Scan(&redemption.ID, &redemption.VoucherID, &redemption.Code,
		&redemption.PointsPrice, &redemption.RedeemedAt, &redemption.ExpiresAt)
	if errors.Is(err, pgx.ErrNoRows) {
		return Redemption{}, false, nil
	}
	return redemption, err == nil, err
}

// lockVisible returns a voucher users can currently redeem, with how often userID
// already did. It stops operators from editing or deactivating its campaign until tx
// ends. Redemptions share the lock.
func (r *PostgresRepo) lockVisible(ctx context.Context, tx pgx.Tx, userID, id string) (Voucher, error) {
	rows, err := tx.Query(ctx, selectVisible+" AND v.id = $2 FOR SHARE OF v", userID, id)
	if err != nil {
		return Voucher{}, err
	}
	voucher, err := pgx.CollectExactlyOneRow(rows, pgx.RowToStructByPos[Voucher])
	if errors.Is(err, pgx.ErrNoRows) {
		return Voucher{}, ErrNotFound
	}
	return voucher, err
}

// assignCode hands one unassigned code to the user. SKIP LOCKED lets concurrent
// redemptions take different codes instead of queueing for the same one.
func (r *PostgresRepo) assignCode(ctx context.Context, tx pgx.Tx, userID string, voucher Voucher, key string) (Redemption, error) {
	redemption := Redemption{VoucherID: voucher.ID, PointsPrice: voucher.PointsPrice}
	var codeID string
	err := tx.QueryRow(ctx, `
		UPDATE voucher_codes SET assigned_at = NOW()
		WHERE id = (
			SELECT id FROM voucher_codes
			WHERE campaign_id = $1 AND assigned_at IS NULL
			LIMIT 1
			FOR UPDATE SKIP LOCKED
		)
		RETURNING id::text, code
	`, voucher.ID).Scan(&codeID, &redemption.Code)
	if errors.Is(err, pgx.ErrNoRows) {
		return Redemption{}, ErrSoldOut
	}
	if err != nil {
		return Redemption{}, err
	}
	err = tx.QueryRow(ctx, `
		INSERT INTO voucher_redemptions (user_id, code_id, idempotency_key, points_price, expires_at)
		VALUES ($1, $2, $3, $4, NOW() + make_interval(days => $5))
		RETURNING id::text, redeemed_at, expires_at
	`, userID, codeID, key, voucher.PointsPrice, voucher.ValidDays).Scan(&redemption.ID, &redemption.RedeemedAt, &redemption.ExpiresAt)
	return redemption, err
}

// selectOwned reads a user's redemptions with the voucher each was for, whether or
// not its campaign is still visible.
const selectOwned = `
	SELECT r.id::text, c.campaign_id::text, c.code, r.points_price, r.redeemed_at, r.expires_at,
		p.name, v.title, v.category, v.terms, v.image_url, r.expires_at <= NOW()
	FROM voucher_redemptions r
	JOIN voucher_codes c ON c.id = r.code_id
	JOIN voucher_campaigns v ON v.id = c.campaign_id
	JOIN partners p ON p.id = v.partner_id
	WHERE r.user_id = $1
`

func scanOwned(row pgx.CollectableRow) (OwnedRedemption, error) {
	var owned OwnedRedemption
	err := row.Scan(&owned.ID, &owned.VoucherID, &owned.Code, &owned.PointsPrice, &owned.RedeemedAt, &owned.ExpiresAt,
		&owned.Partner, &owned.Title, &owned.Category, &owned.Terms, &owned.ImageURL, &owned.Expired)
	return owned, err
}

func (r *PostgresRepo) ownedRedemptions(ctx context.Context, userID string, before *RedemptionPosition, limit int) ([]OwnedRedemption, error) {
	var redeemedAt *time.Time
	var id *string
	if before != nil {
		redeemedAt, id = &before.RedeemedAt, &before.ID
	}
	rows, err := r.db.Query(ctx, selectOwned+`
		AND ($2::timestamptz IS NULL OR (r.redeemed_at, r.id) < ($2, $3::uuid))
		ORDER BY r.redeemed_at DESC, r.id DESC
		LIMIT $4
	`, userID, redeemedAt, id, limit)
	if err != nil {
		return nil, err
	}
	return pgx.CollectRows(rows, scanOwned)
}

func (r *PostgresRepo) ownedRedemption(ctx context.Context, userID, id string) (OwnedRedemption, error) {
	rows, err := r.db.Query(ctx, selectOwned+" AND r.id = $2", userID, id)
	if err != nil {
		return OwnedRedemption{}, err
	}
	owned, err := pgx.CollectExactlyOneRow(rows, scanOwned)
	if errors.Is(err, pgx.ErrNoRows) {
		return OwnedRedemption{}, ErrRedemptionNotFound
	}
	return owned, err
}
