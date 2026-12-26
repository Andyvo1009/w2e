package activity_test

import (
	"context"
	"encoding/json"
	"os"
	"sync"
	"testing"
	"time"
	"uuid"

	"github.com/Andyvo1009/w2e/backend/internal/activity"
	"github.com/Andyvo1009/w2e/backend/internal/challenge"
	"github.com/Andyvo1009/w2e/backend/internal/earning"
	"github.com/Andyvo1009/w2e/backend/internal/voucher"
	"github.com/Andyvo1009/w2e/backend/internal/wallet"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

type allowed struct{}

func (allowed) StepSharingAllowed(context.Context, string) (bool, error) { return true, nil }

func TestHoldRulesUseTheFlagNames(t *testing.T) {
	for _, rule := range []activity.Rule{activity.RuleImpossibleVolume, activity.RuleHighVolume, activity.RuleHighRate} {
		assert.True(t, earning.Suspicious([]string{string(rule)}), rule)
	}
	for _, rule := range []activity.Rule{activity.RuleStepJump, activity.RuleGPSSpeed, activity.RuleGPSErrors, activity.RuleGPSDistance} {
		assert.False(t, earning.Suspicious([]string{string(rule)}), rule)
	}
	for _, rule := range []activity.Rule{activity.RuleGPSSpeed, activity.RuleGPSDistance} {
		assert.True(t, earning.Suspicious([]string{string(activity.RuleStepJump), string(rule)}), rule)
	}
}

func TestSuspiciousSyncIsHeldAndCannotBeRedeemed(t *testing.T) {
	databaseURL := os.Getenv("AUTH_TEST_DATABASE_URL")
	if databaseURL == "" {
		t.Skip("set AUTH_TEST_DATABASE_URL to a migrated test database")
	}
	ctx := t.Context()
	pool, err := pgxpool.New(ctx, databaseURL)
	require.NoError(t, err)
	t.Cleanup(pool.Close)

	var partnerID, campaignID, userID string
	require.NoError(t, pool.QueryRow(ctx, "INSERT INTO partners (name) VALUES ('Hold partner ' || gen_random_uuid()) RETURNING id::text").Scan(&partnerID))
	require.NoError(t, pool.QueryRow(ctx, `
		INSERT INTO voucher_campaigns (partner_id, title, category, points_price, terms, valid_days, active)
		VALUES ($1, 'Hold voucher', 'coffee', 100, 'Terms', 30, TRUE) RETURNING id::text
	`, partnerID).Scan(&campaignID))
	_, err = pool.Exec(ctx, "INSERT INTO voucher_codes (campaign_id, code) VALUES ($1, 'HOLD-1')", campaignID)
	require.NoError(t, err)
	require.NoError(t, pool.QueryRow(ctx, "INSERT INTO users (id) VALUES (gen_random_uuid()) RETURNING id::text").Scan(&userID))
	t.Cleanup(func() {
		for _, query := range []struct{ sql, id string }{
			{"DELETE FROM users WHERE id = $1", userID},
			{"DELETE FROM voucher_codes WHERE campaign_id = $1", campaignID},
			{"DELETE FROM voucher_campaigns WHERE id = $1", campaignID},
			{"DELETE FROM partners WHERE id = $1", partnerID},
		} {
			_, err := pool.Exec(context.Background(), query.sql, query.id)
			assert.NoError(t, err)
		}
	})

	walletService := wallet.NewService(wallet.NewPostgresRepo(pool))
	challenges, err := challenge.NewService(challenge.NewPostgresRepo(pool))
	require.NoError(t, err)
	earningService := earning.NewService(earning.NewPostgresRepo(pool), walletService, challenges)
	service, err := activity.NewService(activity.NewPostgresRepo(pool), allowed{}, earningService)
	require.NoError(t, err)
	vouchers := voucher.NewService(voucher.NewPostgresRepo(pool), walletService)

	now := time.Now()
	year, month, day := now.In(time.FixedZone("ICT", 7*60*60)).Date()
	yesterday := time.Date(year, month, day-1, 0, 0, 0, 0, time.UTC)
	device := uuid.New().String()
	report := []activity.Report{{Day: yesterday, Steps: 60_000, ObservedAt: now}}
	var wg sync.WaitGroup
	for range 5 {
		wg.Go(func() {
			result, err := service.Sync(ctx, userID, "healthkit", device, report)
			if assert.NoError(t, err) && assert.Len(t, result.Days, 1) {
				assert.EqualValues(t, 60_000, result.Days[0].Steps)
			}
		})
	}
	wg.Wait()

	redeem := func(key string) error {
		_, err := vouchers.Redeem(ctx, userID, voucher.RedeemRequest{VoucherID: campaignID, PointsPrice: 100, IdempotencyKey: key})
		return err
	}
	balance, err := walletService.Balance(ctx, userID)
	require.NoError(t, err)
	assert.Zero(t, balance)
	assert.ErrorIs(t, redeem(uuid.New().String()), voucher.ErrInsufficientPoints, "points on hold should not pay for a voucher")

	var holdID int64
	require.NoError(t, pool.QueryRow(ctx, "SELECT id FROM award_holds WHERE user_id = $1", userID).Scan(&holdID))
	key := uuid.New().String()
	for range 5 {
		wg.Go(func() {
			assert.NoError(t, earningService.DecideHold(ctx, holdID, earning.HoldDecision{
				Decision: earning.DecisionApproved, OperatorID: uuid.Nil().String(), Note: "Genuine",
			}))
		})
		wg.Go(func() { _ = redeem(key) }) // either too early or paid once
	}
	wg.Wait()
	require.NoError(t, redeem(key))
	balance, err = walletService.Balance(ctx, userID)
	require.NoError(t, err)
	assert.Zero(t, balance, "one approval should pay for exactly one voucher")

	flags, err := service.DayFlags(ctx, []activity.UserDay{{UserID: userID, Day: yesterday}})
	require.NoError(t, err)
	require.Len(t, flags[activity.UserDay{UserID: userID, Day: yesterday}], 1)
	content, err := json.Marshal(activity.NewFlagResponses(flags[activity.UserDay{UserID: userID, Day: yesterday}]))
	require.NoError(t, err)
	assert.Contains(t, string(content), `"rule":"high_volume"`)
}
