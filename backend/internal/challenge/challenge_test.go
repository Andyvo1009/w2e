package challenge_test

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"os"
	"sync"
	"testing"
	"time"
	"uuid"

	"github.com/Andyvo1009/w2e/backend/internal/activity"
	authhandler "github.com/Andyvo1009/w2e/backend/internal/auth/handler"
	"github.com/Andyvo1009/w2e/backend/internal/auth/service"
	"github.com/Andyvo1009/w2e/backend/internal/challenge"
	"github.com/Andyvo1009/w2e/backend/internal/earning"
	"github.com/Andyvo1009/w2e/backend/internal/wallet"
	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

const operatorID = "00000000-0000-4000-8000-0000000000aa"

// day is a day of March 2031, away from the days that other packages use.
func day(d int) time.Time { return time.Date(2031, 3, d, 0, 0, 0, 0, time.UTC) }

func points(p int32) *int32 { return &p }

// fixture walks for one user and reads their challenge at a chosen time.
type fixture struct {
	t          *testing.T
	pool       *pgxpool.Pool
	challenges *challenge.Service
	earning    *earning.Service
	wallet     *wallet.Service
	userID     string
	synced     time.Time
	mu         sync.Mutex
}

func newFixture(t *testing.T) *fixture {
	t.Helper()
	databaseURL := os.Getenv("AUTH_TEST_DATABASE_URL")
	if databaseURL == "" {
		t.Skip("set AUTH_TEST_DATABASE_URL to a migrated test database")
	}
	pool, err := pgxpool.New(t.Context(), databaseURL)
	require.NoError(t, err)
	t.Cleanup(pool.Close)
	f := &fixture{t: t, pool: pool, wallet: wallet.NewService(wallet.NewPostgresRepo(pool)), synced: day(1)}
	f.challenges, err = challenge.NewService(challenge.NewPostgresRepo(pool))
	require.NoError(t, err)
	f.earning = earning.NewService(earning.NewPostgresRepo(pool), f.wallet, f.challenges)
	f.at(1)
	require.NoError(t, pool.QueryRow(t.Context(), "INSERT INTO users (id) VALUES (gen_random_uuid()) RETURNING id::text").Scan(&f.userID))
	t.Cleanup(func() {
		_, err := pool.Exec(context.Background(), "DELETE FROM users WHERE id = $1", f.userID)
		assert.NoError(t, err)
	})
	return f
}

// at sets the challenges' clock to noon in Vietnam on the day.
func (f *fixture) at(d int) { f.challenges.SetNow(day(d).Add(5 * time.Hour)) }

func (f *fixture) create(details challenge.Details) string {
	f.t.Helper()
	id := uuid.New().String()
	require.NoError(f.t, f.challenges.Create(f.t.Context(), id, details))
	f.t.Cleanup(func() {
		ctx := context.Background()
		_, err := f.pool.Exec(ctx, "DELETE FROM challenge_rewards WHERE challenge_id = $1", id)
		assert.NoError(f.t, err)
		_, err = f.pool.Exec(ctx, "DELETE FROM challenges WHERE id = $1", id)
		assert.NoError(f.t, err)
	})
	return id
}

// start creates a challenge over days 10 to 16 and turns it on.
func (f *fixture) start(target int32, reward *int32) string {
	f.t.Helper()
	id := f.create(challenge.Details{Title: "Tuần đi bộ", FirstDay: day(10), LastDay: day(16), TargetSteps: target, Reward: reward})
	require.NoError(f.t, f.challenges.SetActive(f.t.Context(), id, true))
	return id
}

// sync saves a device's total for a day and awards it, as a step sync does.
func (f *fixture) sync(device string, d int, steps, manual int32) {
	f.mu.Lock()
	f.synced = f.synced.Add(time.Second)
	report := activity.Report{Day: day(d), Steps: steps, ManualSteps: &manual, ObservedAt: f.synced}
	f.mu.Unlock()
	totals, rejected, err := activity.NewPostgresRepo(f.pool).SaveReports(f.t.Context(), f.userID, "healthkit", device,
		[]activity.Report{report}, func(activity.Report, *activity.Report) []activity.Rule { return nil })
	if !assert.NoError(f.t, err) || !assert.Empty(f.t, rejected) {
		return
	}
	_, err = f.earning.AwardDays(f.t.Context(), f.userID, []earning.DayTotal{{Day: totals[0].Day, Steps: totals[0].Steps}})
	assert.NoError(f.t, err)
}

func (f *fixture) progress() challenge.Progress {
	f.t.Helper()
	progress, err := f.challenges.Progress(f.t.Context(), f.userID)
	require.NoError(f.t, err)
	require.NotNil(f.t, progress)
	return *progress
}

// requirePaid checks the ledger's challenge entries for the user.
func (f *fixture) requirePaid(id string, entries int, total int32) {
	f.t.Helper()
	var count int
	var sum int32
	require.NoError(f.t, f.pool.QueryRow(f.t.Context(), `
		SELECT COUNT(*), COALESCE(SUM(amount), 0) FROM points_ledger_entries
		WHERE user_id = $1 AND reason = 'challenge' AND reference = $2
	`, f.userID, id).Scan(&count, &sum))
	require.Equal(f.t, entries, count, "ledger entries")
	require.Equal(f.t, total, sum, "points")
}

func TestConcurrentSyncsPayOnce(t *testing.T) {
	f := newFixture(t)
	id := f.start(70_000, points(500))
	device := uuid.New().String()

	var wg sync.WaitGroup
	for range 4 {
		for d := 10; d <= 16; d++ {
			wg.Go(func() { f.sync(device, d, 10_000, 0) })
		}
	}
	wg.Wait()

	f.requirePaid(id, 1, 500)
	f.at(12)
	progress := f.progress()
	assert.EqualValues(t, 70_000, progress.Steps)
	assert.True(t, progress.Reached)
	assert.True(t, progress.Credited)
	balance, err := f.wallet.Balance(t.Context(), f.userID)
	require.NoError(t, err)
	assert.EqualValues(t, 7*100+500, balance, "the reward comes on top of the daily points")
}

func TestLateAndCorrectedSyncs(t *testing.T) {
	f := newFixture(t)
	id := f.start(20_000, points(300))
	device := uuid.New().String()
	f.sync(device, 9, 50_000, 0)     // before the challenge
	f.sync(device, 17, 50_000, 0)    // after it
	f.sync(device, 10, 15_000, 0)    // counts
	f.sync(device, 11, 9_000, 6_000) // typed in by hand, in part

	f.at(20)
	progress := f.progress()
	assert.Equal(t, challenge.StatusFinished, progress.Status)
	assert.EqualValues(t, 18_000, progress.Steps)
	assert.False(t, progress.Reached)
	f.requirePaid(id, 0, 0)

	f.sync(uuid.New().String(), 16, 2_000, 0)
	assert.True(t, f.progress().Credited, "steps of a challenge day that arrive late should count")
	f.requirePaid(id, 1, 300)

	f.sync(device, 10, 1_000, 0)
	progress = f.progress()
	assert.EqualValues(t, 6_000, progress.Steps)
	assert.True(t, progress.Reached, "a correction should not take the reward back")
	f.sync(device, 10, 15_000, 0)
	f.requirePaid(id, 1, 300)
}

func TestSuspendedUserGetsTheRewardOnRestore(t *testing.T) {
	ctx := t.Context()
	f := newFixture(t)
	id := f.start(10_000, points(300))
	device := uuid.New().String()
	require.NoError(t, f.earning.SetSuspended(ctx, f.userID, operatorID, true, "Review"))
	f.sync(device, 10, 10_000, 0)

	f.requirePaid(id, 0, 0)
	hold, err := f.earning.Hold(ctx, f.userID)
	require.NoError(t, err)
	assert.Equal(t, wallet.Hold{Active: true, Points: 400}, hold, "the day's points and the reward")
	f.at(11)
	progress := f.progress()
	assert.True(t, progress.Reached)
	assert.False(t, progress.Credited)

	var wg sync.WaitGroup
	for d := 11; d <= 16; d++ {
		wg.Go(func() { f.sync(device, d, 10_000, 0) })
	}
	wg.Go(func() { assert.NoError(t, f.earning.SetSuspended(ctx, f.userID, operatorID, false, "Cleared")) })
	wg.Wait()
	f.requirePaid(id, 1, 300)
	status, err := f.earning.Status(ctx, f.userID, 10)
	require.NoError(t, err)
	assert.Zero(t, status.Held)
	balance, err := f.wallet.Balance(ctx, f.userID)
	require.NoError(t, err)
	assert.EqualValues(t, 7*100+300, balance)
}

func TestRestoreRacingTheReward(t *testing.T) {
	ctx := t.Context()
	f := newFixture(t)
	id := f.start(10_000, points(300))
	device := uuid.New().String()
	require.NoError(t, f.earning.SetSuspended(ctx, f.userID, operatorID, true, "Review"))

	var wg sync.WaitGroup
	for range 4 {
		wg.Go(func() { f.sync(device, 10, 10_000, 0) })
	}
	wg.Go(func() { assert.NoError(t, f.earning.SetSuspended(ctx, f.userID, operatorID, false, "Cleared")) })
	wg.Wait()
	f.requirePaid(id, 1, 300)
}

func TestChallengesThatPayNothing(t *testing.T) {
	ctx := t.Context()
	f := newFixture(t)
	id := f.start(1_000, points(300))
	f.at(12)
	require.NoError(t, f.challenges.SetActive(ctx, id, false))
	f.sync(uuid.New().String(), 12, 5_000, 0)
	f.requirePaid(id, 0, 0)

	f.at(1)
	fun := f.start(1_000, nil)
	f.sync(uuid.New().String(), 13, 5_000, 0)
	f.requirePaid(fun, 0, 0)
	f.at(12)
	progress := f.progress()
	assert.Equal(t, fun, progress.ID, "a stopped challenge should be hidden")
	assert.True(t, progress.Reached)
	assert.Nil(t, progress.Reward)
}

func TestProgressPicksTheChallengeToShow(t *testing.T) {
	ctx := t.Context()
	f := newFixture(t)
	ids := map[string]string{}
	for name, days := range map[string][2]int{"first": {5, 8}, "second": {9, 12}, "third": {20, 22}, "fourth": {25, 25}} {
		ids[name] = f.create(challenge.Details{Title: name, FirstDay: day(days[0]), LastDay: day(days[1]), TargetSteps: 1_000})
		require.NoError(t, f.challenges.SetActive(ctx, ids[name], true))
	}
	f.create(challenge.Details{Title: "draft", FirstDay: day(14), LastDay: day(15), TargetSteps: 1_000})

	for _, tt := range []struct {
		now    time.Time
		want   string
		status challenge.Status
	}{
		{day(1), "first", challenge.StatusUpcoming},
		{day(4).Add(17 * time.Hour), "first", challenge.StatusActive}, // midnight in Vietnam
		{day(8).Add(17*time.Hour - time.Second), "first", challenge.StatusActive},
		{day(8).Add(17 * time.Hour), "second", challenge.StatusActive},
		{day(14), "third", challenge.StatusUpcoming},
		{day(28), "fourth", challenge.StatusFinished},
	} {
		f.challenges.SetNow(tt.now)
		progress := f.progress()
		assert.Equal(t, tt.want, progress.Title, "at %s", tt.now)
		assert.Equal(t, tt.status, progress.Status, "at %s", tt.now)
	}
}

func TestRulesAreFixedOnceStarted(t *testing.T) {
	ctx := t.Context()
	f := newFixture(t)
	id := f.start(1_000, points(300))
	details := challenge.Details{Title: "Tuần đi bộ", FirstDay: day(10), LastDay: day(16), TargetSteps: 2_000, Reward: points(300)}
	require.NoError(t, f.challenges.Update(ctx, id, details), "one that is on can change until it starts")

	overlapping := details
	overlapping.FirstDay, overlapping.LastDay = day(16), day(20)
	other := f.create(overlapping)
	assert.ErrorIs(t, f.challenges.SetActive(ctx, other, true), challenge.ErrOverlap)
	overlapping.FirstDay = day(17)
	require.NoError(t, f.challenges.Update(ctx, other, overlapping))
	require.NoError(t, f.challenges.SetActive(ctx, other, true))
	overlapping.FirstDay = day(16)
	assert.ErrorIs(t, f.challenges.Update(ctx, other, overlapping), challenge.ErrOverlap)

	f.at(10)
	for name, change := range map[string]func(*challenge.Details){
		"target":    func(d *challenge.Details) { d.TargetSteps = 1_000 },
		"last day":  func(d *challenge.Details) { d.LastDay = day(15) },
		"reward":    func(d *challenge.Details) { d.Reward = points(400) },
		"no reward": func(d *challenge.Details) { d.Reward = nil },
	} {
		changed := details
		change(&changed)
		assert.ErrorIs(t, f.challenges.Update(ctx, id, changed), challenge.ErrStarted, name)
	}
	details.Title = " Tuần mới "
	require.NoError(t, f.challenges.Update(ctx, id, details))
	require.NoError(t, f.challenges.SetActive(ctx, id, false))
	saved, err := f.challenges.Get(ctx, id)
	require.NoError(t, err)
	assert.Equal(t, "Tuần mới", saved.Title)
	assert.Equal(t, challenge.StatusStopped, saved.Status)
	assert.ErrorIs(t, f.challenges.SetActive(ctx, id, true), challenge.ErrStarted, "turning it off is final")

	f.at(1)
	draft := f.create(challenge.Details{Title: "Nháp", FirstDay: day(3), LastDay: day(4), TargetSteps: 1_000})
	f.at(4)
	assert.ErrorIs(t, f.challenges.SetActive(ctx, draft, true), challenge.ErrFirstDayPassed)
	assert.ErrorIs(t, f.challenges.SetActive(ctx, uuid.New().String(), true), challenge.ErrNotFound)
}

func TestInvalidDetails(t *testing.T) {
	f := newFixture(t)
	f.at(10)
	err := f.challenges.Create(t.Context(), uuid.New().String(), challenge.Details{Title: " ", FirstDay: day(9), LastDay: day(8), Reward: points(0)})
	assert.Equal(t, challenge.InvalidFieldsError{
		challenge.FieldTitle, challenge.FieldFirstDay, challenge.FieldLastDay, challenge.FieldTargetSteps, challenge.FieldReward,
	}, err)
	month := challenge.Details{Title: "Tháng", FirstDay: day(10), LastDay: day(10).AddDate(0, 0, 31), TargetSteps: 1}
	assert.Equal(t, challenge.InvalidFieldsError{challenge.FieldLastDay}, f.challenges.Create(t.Context(), uuid.New().String(), month))
	month.LastDay = day(10).AddDate(0, 0, 30)
	f.create(month)
}

func TestHandler(t *testing.T) {
	f := newFixture(t)
	id := f.start(20_000, points(300))
	router := chi.NewRouter()
	challenge.NewHandler(f.challenges).Register(router)
	get := func() string {
		session := service.SessionRecord{User: service.User{ID: f.userID}}
		res := httptest.NewRecorder()
		router.ServeHTTP(res, httptest.NewRequest(http.MethodGet, "/challenge", nil).WithContext(authhandler.WithSession(t.Context(), session)))
		require.Equal(t, http.StatusOK, res.Code)
		return res.Body.String()
	}
	f.sync(uuid.New().String(), 10, 21_000, 0)
	f.at(10)
	assert.JSONEq(t, `{"challenge":{"id":"`+id+`","title":"Tuần đi bộ","status":"active","first_day":"2031-03-10","last_day":"2031-03-16",
		"target_steps":20000,"steps":21000,"reached":true,"reward_points":300,"reward_credited":true}}`, get())

	none, err := json.Marshal(challenge.ToResponse(nil))
	require.NoError(t, err)
	assert.JSONEq(t, `{"challenge":null}`, string(none))
}
