package activity

import (
	"errors"
	"net/http"
	"sync"
	"testing"
	"time"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestValidate(t *testing.T) {
	service := testService(t, nil, consentStub{allowed: true})
	today := Report{Day: date(21), Steps: 10, ObservedAt: fixedNow}
	tests := []struct {
		name    string
		source  string
		reports []Report
		valid   bool
	}{
		{"today in Vietnam", "healthkit", []Report{today}, true},
		{"zero steps", "healthkit", []Report{{Day: date(21), Steps: 0, ObservedAt: fixedNow}}, true},
		{"oldest allowed", "health_connect", []Report{{Day: date(14), Steps: 1, ObservedAt: fixedNow}}, true},
		{"too old", "healthkit", []Report{{Day: date(13), Steps: 1, ObservedAt: fixedNow}}, false},
		{"future day", "healthkit", []Report{{Day: date(22), Steps: 1, ObservedAt: fixedNow}}, false},
		{"negative", "healthkit", []Report{{Day: date(21), Steps: -1, ObservedAt: fixedNow}}, false},
		{"future reading", "healthkit", []Report{{Day: date(21), Steps: 1, ObservedAt: fixedNow.Add(time.Hour)}}, false},
		{"read before the day", "healthkit", []Report{{Day: date(21), Steps: 1, ObservedAt: fixedNow.Add(-time.Hour)}}, false},
		{"some steps typed in", "healthkit", []Report{withManual(today, 4)}, true},
		{"all steps typed in", "healthkit", []Report{withManual(today, 10)}, true},
		{"more typed in than counted", "healthkit", []Report{withManual(today, 11)}, false},
		{"negative typed in", "healthkit", []Report{withManual(today, -1)}, false},
		{"duplicate day", "healthkit", []Report{today, today}, false},
		{"empty", "healthkit", nil, false},
		{"unknown source", "manual", []Report{today}, false},
	}
	for _, test := range tests {
		t.Run(test.name, func(t *testing.T) {
			err := service.validate(test.source, test.reports)
			if test.valid {
				assert.NoError(t, err)
			} else {
				assert.ErrorIs(t, err, ErrInvalidReport)
			}
		})
	}
}

func TestSaveReports(t *testing.T) {
	pool := testPool(t)
	userID, otherID := createUser(t, pool), createUser(t, pool)
	repo := NewPostgresRepo(pool)
	save := func(device string, steps int32, observedAt time.Time) int32 {
		t.Helper()
		totals, rejected, err := repo.SaveReports(t.Context(), userID, "healthkit", device, []Report{{Day: date(21), Steps: steps, ObservedAt: observedAt}}, noRules)
		require.NoError(t, err)
		assert.Empty(t, rejected)
		require.Len(t, totals, 1)
		assert.True(t, totals[0].Day.Equal(date(21)))
		return totals[0].Steps
	}

	assert.EqualValues(t, 3000, save(phone, 3000, fixedNow))
	assert.EqualValues(t, 3000, save(phone, 3000, fixedNow), "a replay should not add steps")
	assert.EqualValues(t, 6420, save(phone, 6420, fixedNow.Add(time.Hour)), "a later reading should replace the total")
	assert.EqualValues(t, 6420, save(phone, 3000, fixedNow), "an older reading should be ignored")
	assert.EqualValues(t, 6000, save(phone, 6000, fixedNow.Add(2*time.Hour)), "a corrected lower total should apply")
	assert.EqualValues(t, 6500, save(tablet, 6500, fixedNow), "devices should use the highest total")

	var wg sync.WaitGroup
	for i := range 20 {
		wg.Go(func() {
			_, _, err := repo.SaveReports(t.Context(), userID, "healthkit", phone, []Report{
				{Day: date(21), Steps: int32(7000 + i), ObservedAt: fixedNow.Add(3*time.Hour + time.Duration(i)*time.Second)},
				{Day: date(20), Steps: int32(i), ObservedAt: fixedNow.Add(time.Duration(i) * time.Second)},
			}, noRules)
			assert.NoError(t, err)
		})
	}
	wg.Wait()

	total, err := repo.DailySteps(t.Context(), userID, date(21))
	require.NoError(t, err)
	require.NotNil(t, total)
	assert.EqualValues(t, 7019, total.Steps, "concurrent writes should keep the latest reading")

	total, err = repo.DailySteps(t.Context(), otherID, date(21))
	require.NoError(t, err)
	assert.Nil(t, total, "users should not see each other's steps")

	total, err = repo.DailySteps(t.Context(), userID, date(19))
	require.NoError(t, err)
	assert.Nil(t, total, "a day without a sync should have no total")
}

func TestSimultaneousSyncsDoNotDeadlock(t *testing.T) {
	ctx := t.Context()
	pool := testPool(t)
	userID := createUser(t, pool)
	repo := NewPostgresRepo(pool)
	reports := []Report{
		{Day: date(20), Steps: 2000, ObservedAt: fixedNow},
		{Day: date(21), Steps: 2100, ObservedAt: fixedNow},
	}
	_, _, err := repo.SaveReports(ctx, userID, "healthkit", phone, reports[1:], noRules)
	require.NoError(t, err)

	// The first sync has locked day 21, and day 20 had no row to lock. Then day 20 appears and a
	// second sync starts, which could lock day 20 and wait for day 21.
	second := make(chan error, 1)
	var once sync.Once
	_, _, err = repo.SaveReports(ctx, userID, "healthkit", phone, reports, func(Report, *Report) []Rule {
		once.Do(func() {
			_, err := pool.Exec(ctx, `
				INSERT INTO step_reports (user_id, day, source, device_id, steps, observed_at)
				VALUES ($1, $2, 'healthkit', $3, 1, $4)
			`, userID, date(20), phone, fixedNow.Add(-time.Hour))
			require.NoError(t, err)
			go func() {
				_, _, err := repo.SaveReports(ctx, userID, "healthkit", phone, reports, noRules)
				second <- err
			}()
			require.Eventually(t, func() bool {
				var waiting bool
				err := pool.QueryRow(ctx, `
					SELECT EXISTS (SELECT 1 FROM pg_stat_activity
						WHERE datname = current_database() AND wait_event_type = 'Lock' AND query LIKE '%FOR %UPDATE%')
				`).Scan(&waiting)
				return err == nil && waiting
			}, 5*time.Second, 10*time.Millisecond, "the second sync should wait for the first")
		})
		return nil
	})
	require.NoError(t, err)
	require.NoError(t, <-second)
}

func TestHandlerRejectsBadRequests(t *testing.T) {
	router := testRouter(testService(t, nil, consentStub{allowed: true}))
	const day = `{"date":"2026-12-21","steps":1,"observed_at":"2026-12-21T00:20:00+07:00"}`
	tests := []struct {
		name string
		body string
		code string
	}{
		{"empty object", `{}`, "invalid_request"},
		{"invalid device ID", `{"source":"healthkit","device_id":"x","days":[` + day + `]}`, "invalid_request"},
		{"no days", `{"source":"healthkit","device_id":"` + phone + `","days":[]}`, "invalid_step_report"},
		{"invalid date", `{"source":"healthkit","device_id":"` + phone + `","days":[{"date":"21/12/2026","steps":1,"observed_at":"2026-12-21T00:20:00+07:00"}]}`, "invalid_request"},
		{"missing steps", `{"source":"healthkit","device_id":"` + phone + `","days":[{"date":"2026-12-21","observed_at":"2026-12-21T00:20:00+07:00"}]}`, "invalid_request"},
		{"client user ID", `{"user_id":"x","source":"healthkit","device_id":"` + phone + `","days":[` + day + `]}`, "invalid_request"},
	}
	for _, test := range tests {
		t.Run(test.name, func(t *testing.T) {
			res := sendRequest(router, http.MethodPost, "/health/sync", test.body)
			assert.Equal(t, http.StatusBadRequest, res.Code)
			assert.JSONEq(t, `{"code":"`+test.code+`"}`, res.Body.String())
		})
	}
}

func TestSyncRequiresConsent(t *testing.T) {
	const body = `{"source":"healthkit","device_id":"` + phone + `","days":[{"date":"2026-12-21","steps":1,"observed_at":"2026-12-21T00:20:00+07:00"}]}`
	tests := []struct {
		name    string
		consent consentStub
		status  int
		code    string
	}{
		{"not granted", consentStub{}, http.StatusForbidden, "consent_required"},
		{"check failed", consentStub{err: errors.New("database unavailable")}, http.StatusInternalServerError, "internal_error"},
	}
	for _, test := range tests {
		t.Run(test.name, func(t *testing.T) {
			// The nil repository makes the test fail if Sync tries to save the steps.
			router := testRouter(testService(t, nil, test.consent))
			res := sendRequest(router, http.MethodPost, "/health/sync", body)
			assert.Equal(t, test.status, res.Code)
			assert.JSONEq(t, `{"code":"`+test.code+`"}`, res.Body.String())
		})
	}
}

func TestSyncKeepsStepsWhenAwardingFails(t *testing.T) {
	ctx := t.Context()
	pool := testPool(t)
	userID := createUser(t, pool)
	repo := NewPostgresRepo(pool)
	reports := []Report{{Day: date(21), Steps: 4_200, ObservedAt: fixedNow}}

	awardErr := errors.New("points unavailable")
	_, err := testServiceWithPoints(t, repo, consentStub{allowed: true}, pointsStub{err: awardErr}).
		Sync(ctx, userID, "healthkit", phone, reports)
	require.ErrorIs(t, err, awardErr)
	total, err := repo.DailySteps(ctx, userID, date(21))
	require.NoError(t, err)
	require.NotNil(t, total, "steps should commit before points are awarded")
	assert.EqualValues(t, 4_200, total.Steps)

	result, err := testService(t, repo, consentStub{allowed: true}).Sync(ctx, userID, "healthkit", phone, reports)
	require.NoError(t, err, "a retry should award the points")
	require.Len(t, result.Days, 1)
	require.NotNil(t, result.Days[0].Points)
	assert.EqualValues(t, 42, *result.Days[0].Points)
}
