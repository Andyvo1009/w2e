package activity

import (
	"context"
	"encoding/json"
	"sync"
	"testing"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func newDevice(t *testing.T, pool *pgxpool.Pool) string {
	t.Helper()
	var id string
	require.NoError(t, pool.QueryRow(t.Context(), "SELECT gen_random_uuid()::text").Scan(&id))
	return id
}

func TestManualStepsDoNotCount(t *testing.T) {
	pool := testPool(t)
	userID := createUser(t, pool)
	repo := NewPostgresRepo(pool)
	device, otherDevice := newDevice(t, pool), newDevice(t, pool)
	save := func(device string, report Report) int32 {
		t.Helper()
		totals, _, err := repo.SaveReports(t.Context(), userID, "healthkit", device, []Report{report}, noRules)
		require.NoError(t, err)
		require.Len(t, totals, 1)
		return totals[0].Steps
	}
	report := func(steps int32, minutes int) Report {
		return Report{Day: date(21), Steps: steps, ObservedAt: fixedNow.Add(time.Duration(minutes) * time.Minute)}
	}

	assert.EqualValues(t, 3000, save(device, withManual(report(9000, 0), 6000)))
	assert.EqualValues(t, 3000, save(device, report(9000, 0)), "a replay without the manual steps should be ignored")
	assert.EqualValues(t, 3500, save(device, withManual(report(3500, 1), 0)), "deleting the manual entry should apply")
	assert.EqualValues(t, 4000, save(otherDevice, withManual(report(20_000, 1), 16_000)), "devices should be compared by eligible steps")

	total, err := repo.DailySteps(t.Context(), userID, date(21))
	require.NoError(t, err)
	require.NotNil(t, total)
	assert.EqualValues(t, 4000, total.Steps)
}

func TestDeviceDayCountsForOneAccount(t *testing.T) {
	pool := testPool(t)
	first, second := createUser(t, pool), createUser(t, pool)
	repo := NewPostgresRepo(pool)
	device, ownDevice := newDevice(t, pool), newDevice(t, pool)
	report := func(day int) Report {
		return Report{Day: date(day), Steps: 5000, ObservedAt: fixedNow}
	}

	_, rejected, err := repo.SaveReports(t.Context(), first, "healthkit", device, []Report{report(20)}, noRules)
	require.NoError(t, err)
	assert.Empty(t, rejected)

	totals, rejected, err := repo.SaveReports(t.Context(), second, "healthkit", device, []Report{report(21), report(20)}, noRules)
	require.NoError(t, err)
	require.Len(t, totals, 1, "only the free day should count")
	assert.True(t, totals[0].Day.Equal(date(21)))
	require.Len(t, rejected, 1)
	assert.True(t, rejected[0].Day.Equal(date(20)))
	assert.Equal(t, ReasonOtherAccount, rejected[0].Reason)

	_, rejected, err = repo.SaveReports(t.Context(), second, "health_connect", device, []Report{report(20)}, noRules)
	require.NoError(t, err)
	assert.Len(t, rejected, 1, "changing the source should not free the day")

	totals, rejected, err = repo.SaveReports(t.Context(), second, "healthkit", ownDevice, []Report{report(20)}, noRules)
	require.NoError(t, err)
	assert.Empty(t, rejected, "the account's own device should still count")
	require.Len(t, totals, 1)

	totals, rejected, err = repo.SaveReports(t.Context(), second, "healthkit", device, []Report{report(20)}, noRules)
	require.NoError(t, err)
	assert.Len(t, rejected, 1)
	require.Len(t, totals, 1, "a rejected day should still report its accepted total")

	totals, rejected, err = repo.SaveReports(t.Context(), first, "healthkit", device, []Report{report(20)}, noRules)
	require.NoError(t, err)
	assert.Empty(t, rejected, "the first account should keep the day")
	require.Len(t, totals, 1)
}

func TestConcurrentAccountsClaimADayOnce(t *testing.T) {
	pool := testPool(t)
	repo := NewPostgresRepo(pool)
	users := make([]string, 8)
	for i := range users {
		users[i] = createUser(t, pool)
	}

	for range 10 {
		device := newDevice(t, pool)
		var wg sync.WaitGroup
		for i, user := range users {
			reports := []Report{{Day: date(20), Steps: 5000, ObservedAt: fixedNow}, {Day: date(21), Steps: 5000, ObservedAt: fixedNow}}
			if i%2 == 1 {
				reports[0], reports[1] = reports[1], reports[0]
			}
			wg.Go(func() {
				_, _, err := repo.SaveReports(context.Background(), user, "healthkit", device, reports, noRules)
				assert.NoError(t, err)
			})
		}
		wg.Wait()

		var days, owners int
		require.NoError(t, pool.QueryRow(t.Context(),
			"SELECT COUNT(*), COUNT(DISTINCT user_id) FROM step_reports WHERE device_id = $1", device).Scan(&days, &owners))
		assert.Equal(t, 2, days, "each day should be saved once")
		assert.Equal(t, 1, owners)
	}
}

func TestSyncReportsRejectedDays(t *testing.T) {
	pool := testPool(t)
	first, second := createUser(t, pool), createUser(t, pool)
	service := testService(t, NewPostgresRepo(pool), consentStub{allowed: true})
	device := newDevice(t, pool)

	result, err := service.Sync(t.Context(), first, "healthkit", device, []Report{withManual(Report{Day: date(21), Steps: 900, ObservedAt: fixedNow}, 400)})
	require.NoError(t, err)
	assert.Empty(t, result.Rejected)
	require.Len(t, result.Days, 1)
	assert.EqualValues(t, 500, result.Days[0].Steps)
	assert.EqualValues(t, 5, *result.Days[0].Points, "manual steps should not earn")

	response, err := json.Marshal(toSyncResponse(result))
	require.NoError(t, err)
	assert.Contains(t, string(response), `"rejected":[]`)

	result, err = service.Sync(t.Context(), second, "healthkit", device, []Report{{Day: date(21), Steps: 900, ObservedAt: fixedNow}})
	require.NoError(t, err)
	response, err = json.Marshal(toSyncResponse(result))
	require.NoError(t, err)
	assert.JSONEq(t, `{"days":[],"rejected":[{"date":"2026-12-21","reason":"counted_for_other_account"}]}`, string(response))
}

func TestAbuseRulesAndClaims(t *testing.T) {
	ctx := t.Context()
	pool := testPool(t)
	first, second := createUser(t, pool), createUser(t, pool)
	service := testService(t, NewPostgresRepo(pool), consentStub{allowed: true})
	device := newDevice(t, pool)
	report := func(steps int32) Report { return Report{Day: date(20), Steps: steps, ObservedAt: fixedNow} }
	flags := func(userID string) (count int) {
		t.Helper()
		require.NoError(t, pool.QueryRow(ctx, "SELECT COUNT(*) FROM step_flags WHERE user_id = $1", userID).Scan(&count))
		return count
	}

	result, err := service.Sync(ctx, first, "healthkit", device, []Report{report(100_001)})
	require.NoError(t, err)
	assert.Equal(t, []Rejection{{date(20), ReasonImpossibleVolume}}, result.Rejected)
	assert.Empty(t, result.Days)
	assert.Equal(t, 1, flags(first))

	result, err = service.Sync(ctx, second, "healthkit", device, []Report{report(5_000)})
	require.NoError(t, err)
	assert.Empty(t, result.Rejected, "a rejected total should not claim the day")
	require.Len(t, result.Days, 1)

	result, err = service.Sync(ctx, first, "healthkit", device, []Report{report(60_000)})
	require.NoError(t, err)
	assert.Equal(t, []Rejection{{date(20), ReasonOtherAccount}}, result.Rejected)
	assert.Equal(t, 1, flags(first), "a day that counts for another account should not be flagged")

	result, err = service.Sync(ctx, second, "healthkit", newDevice(t, pool), []Report{withManual(report(150_000), 144_000)})
	require.NoError(t, err)
	assert.Empty(t, result.Rejected, "typed-in steps should not reject the day")
	require.Len(t, result.Days, 1)
	assert.EqualValues(t, 6_000, result.Days[0].Steps)
	assert.Zero(t, flags(second))
}
