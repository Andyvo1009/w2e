package analytics

import (
	"context"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"
)

type PostgresRepo struct {
	db *pgxpool.Pool
}

func NewPostgresRepo(db *pgxpool.Pool) *PostgresRepo {
	return &PostgresRepo{db: db}
}

// recordActiveDay is safe to repeat. A deleted account records nothing.
func (r *PostgresRepo) recordActiveDay(ctx context.Context, userID string, day time.Time) error {
	_, err := r.db.Exec(ctx, `
		INSERT INTO user_active_days (user_id, day)
		SELECT id, $2 FROM users WHERE id = $1
		ON CONFLICT DO NOTHING
	`, userID, day)
	return err
}

// report computes the funnel for customers who signed up between from and to,
// counting D1 and D7 only for days before today.
func (r *PostgresRepo) report(ctx context.Context, cohort Cohort, today time.Time) (Report, error) {
	var report Report
	err := r.db.QueryRow(ctx, `
		WITH cohort AS (
			SELECT id, (created_at AT TIME ZONE 'Asia/Ho_Chi_Minh')::date AS signup_day
			FROM users
			WHERE role = 'customer'
				AND ($1::date IS NULL OR (created_at AT TIME ZONE 'Asia/Ho_Chi_Minh')::date >= $1::date)
				AND ($2::date IS NULL OR (created_at AT TIME ZONE 'Asia/Ho_Chi_Minh')::date <= $2::date)
		), members AS (
			SELECT c.signup_day,
				EXISTS (SELECT 1 FROM health_consents h WHERE h.user_id = c.id AND h.status = 'granted') AS consented,
				EXISTS (SELECT 1 FROM step_reports s WHERE s.user_id = c.id) AS synced,
				EXISTS (SELECT 1 FROM user_active_days a WHERE a.user_id = c.id AND a.day = c.signup_day + 1) AS d1,
				EXISTS (SELECT 1 FROM user_active_days a WHERE a.user_id = c.id AND a.day = c.signup_day + 7) AS d7,
				awards.days, awards.steps, awards.points,
				spent.redemptions, spent.points AS spent, spent.cost, spent.uncosted
			FROM cohort c
			CROSS JOIN LATERAL (
				SELECT COUNT(*) AS days, COALESCE(SUM(eligible_steps), 0) AS steps, COALESCE(SUM(points), 0)
					+ (SELECT COALESCE(SUM(points), 0) FROM challenge_rewards WHERE user_id = c.id)
					-- Points that a review rejected were never earned.
					- (SELECT COALESCE(SUM(u.points), 0) FROM uncredited_daily_awards u
						JOIN blocked_award_days b ON b.user_id = u.user_id AND b.day = u.day AND b.rejected
						WHERE u.user_id = c.id)
					- (SELECT COALESCE(SUM(points), 0) FROM uncredited_challenge_rewards
						WHERE user_id = c.id AND NOT payable AND NOT on_hold) AS points
				FROM daily_point_awards WHERE user_id = c.id
			) awards
			CROSS JOIN LATERAL (
				SELECT COUNT(*) AS redemptions, COALESCE(SUM(r.points_price), 0) AS points,
					COALESCE(SUM(v.unit_cost_vnd), 0) AS cost, COUNT(*) FILTER (WHERE v.unit_cost_vnd IS NULL) AS uncosted
				FROM voucher_redemptions r
				JOIN voucher_codes k ON k.id = r.code_id
				JOIN voucher_campaigns v ON v.id = k.campaign_id
				WHERE r.user_id = c.id
			) spent
		)
		SELECT COUNT(*),
			COUNT(*) FILTER (WHERE consented),
			COUNT(*) FILTER (WHERE synced),
			COUNT(*) FILTER (WHERE signup_day + 1 < $3::date),
			COUNT(*) FILTER (WHERE signup_day + 1 < $3::date AND d1),
			COUNT(*) FILTER (WHERE signup_day + 7 < $3::date),
			COUNT(*) FILTER (WHERE signup_day + 7 < $3::date AND d7),
			COALESCE(SUM(days), 0)::bigint,
			COALESCE(SUM(steps), 0)::bigint,
			COUNT(*) FILTER (WHERE points > 0),
			COUNT(*) FILTER (WHERE redemptions > 0),
			COALESCE(SUM(redemptions), 0)::bigint,
			COALESCE(SUM(points), 0)::bigint,
			COALESCE(SUM(spent), 0)::bigint,
			COALESCE(SUM(cost), 0)::bigint,
			COALESCE(SUM(uncosted), 0)::bigint
		FROM members
	`, cohort.From, cohort.To, today).Scan(
		&report.Signups, &report.Consented, &report.Synced,
		&report.D1Eligible, &report.D1Retained, &report.D7Eligible, &report.D7Retained,
		&report.AwardDays, &report.AcceptedSteps, &report.Earners, &report.Redeemers, &report.Redemptions,
		&report.PointsAwarded, &report.PointsSpent, &report.RewardCostVND, &report.UncostedRedemptions,
	)
	return report, err
}
