package activity

import (
	"sync"
	"testing"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

// setGoal records a goal in force from the day, or for every earlier day when day is 0.
func setGoal(t *testing.T, pool *pgxpool.Pool, userID string, day int, goal *int32) {
	t.Helper()
	effective := "-infinity"
	if day > 0 {
		effective = date(day).Format(time.DateOnly)
	}
	_, err := pool.Exec(t.Context(), `
		INSERT INTO step_goal_changes (user_id, effective_day, goal) VALUES ($1, $2::text::date, $3)
		ON CONFLICT (user_id, effective_day) DO UPDATE SET goal = EXCLUDED.goal
	`, userID, effective, goal)
	require.NoError(t, err)
}

func goalOf(steps int32) *int32 { return &steps }

// streakTest syncs steps for one user and reads the streak at a chosen time.
type streakTest struct {
	t       *testing.T
	pool    *pgxpool.Pool
	service *Service
	userID  string
	device  string
	// Each sync is read later than the one before it.
	synced time.Duration
}

func newStreakTest(t *testing.T) *streakTest {
	t.Helper()
	pool := testPool(t)
	return &streakTest{
		t: t, pool: pool, service: testService(t, NewPostgresRepo(pool), consentStub{allowed: true}),
		userID: createUser(t, pool), device: newDevice(t, pool),
	}
}

func (s *streakTest) sync(device string, steps map[int]int32) {
	s.t.Helper()
	s.synced += time.Second
	var reports []Report
	for day, total := range steps {
		reports = append(reports, Report{Day: date(day), Steps: total, ObservedAt: fixedNow.Add(s.synced)})
	}
	_, err := s.service.Sync(s.t.Context(), s.userID, "healthkit", device, reports)
	require.NoError(s.t, err)
}

func (s *streakTest) check(current, longest int32, message string) Streak {
	s.t.Helper()
	streak, err := s.service.Streak(s.t.Context(), s.userID)
	require.NoError(s.t, err)
	assert.Equal(s.t, current, streak.Current, "current: %s", message)
	assert.Equal(s.t, longest, streak.Longest, "longest: %s", message)
	assert.Len(s.t, streak.Week, 7)
	return streak
}

func TestStreakFollowsLateAndCorrectedSyncs(t *testing.T) {
	s := newStreakTest(t)
	streak := s.check(0, 0, "no steps yet")
	assert.Nil(t, streak.Week[6].Steps)
	assert.EqualValues(t, defaultStepGoal, streak.Week[6].Goal)

	setGoal(t, s.pool, s.userID, 0, goalOf(5000))
	s.sync(s.device, map[int]int32{15: 5000, 16: 5000, 17: 5000, 19: 5000, 20: 9000, 21: 4999})
	streak = s.check(2, 3, "today is still open, and day 18 is a gap")
	assert.False(t, streak.Week[6].reached())
	assert.True(t, streak.Week[0].Day.Equal(date(15)))
	assert.Nil(t, streak.Week[3].Steps, "a day without a sync differs from zero steps")

	s.sync(s.device, map[int]int32{21: 5000})
	s.sync(s.device, map[int]int32{21: 5000})
	s.check(3, 3, "a repeated sync should count today once")

	s.sync(s.device, map[int]int32{18: 6000})
	s.check(7, 7, "a late sync should join the runs around it")

	s.sync(s.device, map[int]int32{20: 100})
	s.check(1, 5, "a lower corrected total should end the run")
}

func TestStreakCountsAcceptedStepsOnly(t *testing.T) {
	s := newStreakTest(t)
	tablet := newDevice(t, s.pool)
	setGoal(t, s.pool, s.userID, 0, goalOf(5000))

	s.sync(s.device, map[int]int32{20: 3000, 21: 3000})
	s.sync(tablet, map[int]int32{20: 3000, 21: 5000})
	s.check(1, 1, "devices should not be added together")

	s.sync(s.device, map[int]int32{20: maxDailySteps + 1})
	s.check(1, 1, "a rejected total should not count")

	_, err := s.service.Sync(t.Context(), s.userID, "healthkit", tablet, []Report{
		withManual(Report{Day: date(20), Steps: 9000, ObservedAt: fixedNow.Add(time.Minute)}, 4001),
	})
	require.NoError(t, err)
	s.check(1, 1, "steps typed in by hand should not count")

	other := createUser(t, s.pool)
	streak, err := s.service.Streak(t.Context(), other)
	require.NoError(t, err)
	assert.Zero(t, streak.Longest, "users should not share streaks")
}

func TestStreakAroundVietnamMidnight(t *testing.T) {
	s := newStreakTest(t)
	setGoal(t, s.pool, s.userID, 0, goalOf(5000))
	s.sync(s.device, map[int]int32{19: 5000, 20: 5000, 21: 5000})

	midnight := time.Date(2026, 12, 21, 17, 0, 0, 0, time.UTC) // 00:00 on 22 December in Vietnam
	for _, test := range []struct {
		now      time.Time
		day      int
		current  int32
		done     bool
		scenario string
	}{
		{midnight.Add(-time.Second), 21, 3, true, "the last second of a done day"},
		{midnight, 22, 3, false, "a new day is open, not missed"},
		{midnight.Add(24*time.Hour - time.Second), 22, 3, false, "still open in its last second"},
		{midnight.Add(24 * time.Hour), 23, 0, false, "the day passed without reaching the goal"},
	} {
		s.service.now = func() time.Time { return test.now }
		streak := s.check(test.current, 3, test.scenario)
		assert.True(t, streak.Week[6].Day.Equal(date(test.day)), test.scenario)
		assert.Equal(t, test.done, streak.Week[6].reached(), test.scenario)
	}
}

func TestStreakKeepsEachDaysGoal(t *testing.T) {
	s := newStreakTest(t)
	s.sync(s.device, map[int]int32{17: 8000, 18: 8000, 19: 6000, 20: 6000, 21: 6000})
	s.check(0, 2, "days without a goal should use the default")

	setGoal(t, s.pool, s.userID, 19, goalOf(6000))
	streak := s.check(5, 5, "a lower goal should apply from its day on")
	assert.EqualValues(t, defaultStepGoal, streak.Week[3].Goal)
	assert.EqualValues(t, 6000, streak.Week[4].Goal)

	setGoal(t, s.pool, s.userID, 21, goalOf(10_000))
	s.check(4, 4, "raising today's goal should reopen today and keep the past")
	setGoal(t, s.pool, s.userID, 21, goalOf(3000))
	s.check(5, 5, "the last goal set today should apply to today")
	setGoal(t, s.pool, s.userID, 21, nil)
	streak = s.check(4, 4, "clearing the goal should return to the default")
	assert.EqualValues(t, defaultStepGoal, streak.Week[6].Goal)
}

func TestGoalChangesAreRecorded(t *testing.T) {
	ctx := t.Context()
	pool := testPool(t)
	userID := createUser(t, pool)
	update := func(goal *int32) {
		t.Helper()
		_, err := pool.Exec(ctx, "UPDATE users SET daily_step_goal = $2 WHERE id = $1", userID, goal)
		require.NoError(t, err)
	}
	// Lists the goals as "<days since today, or first>:<goal>".
	recorded := func() (changes []string) {
		t.Helper()
		require.NoError(t, pool.QueryRow(ctx, `
			SELECT COALESCE(array_agg(
				CASE WHEN isfinite(effective_day)
					THEN (effective_day - (NOW() AT TIME ZONE 'Asia/Ho_Chi_Minh')::date)::text ELSE 'first' END
				|| ':' || COALESCE(goal::text, 'none') ORDER BY effective_day), '{}')
			FROM step_goal_changes WHERE user_id = $1
		`, userID).Scan(&changes))
		return changes
	}

	update(nil)
	assert.Empty(t, recorded(), "saving a profile without changing the goal should record nothing")
	update(goalOf(7000))
	update(goalOf(6000))
	assert.Equal(t, []string{"first:6000"}, recorded(), "a new account's first goal should cover its earlier days")

	_, err := pool.Exec(ctx, "UPDATE users SET created_at = NOW() - INTERVAL '3 days' WHERE id = $1", userID)
	require.NoError(t, err)
	update(goalOf(9000))
	update(goalOf(4000))
	assert.Equal(t, []string{"first:6000", "0:4000"}, recorded(), "a later change should start today")
	update(nil)
	assert.Equal(t, []string{"first:6000", "0:none"}, recorded())
}

func TestStreakWithConcurrentSyncs(t *testing.T) {
	s := newStreakTest(t)
	tablet := newDevice(t, s.pool)
	setGoal(t, s.pool, s.userID, 0, goalOf(5000))

	var wg sync.WaitGroup
	for i := range 20 {
		device := s.device
		if i%2 == 1 {
			device = tablet
		}
		wg.Go(func() {
			var reports []Report
			for day := 15; day <= 21; day++ {
				reports = append(reports, Report{Day: date(day), Steps: int32(4981 + i), ObservedAt: fixedNow.Add(time.Duration(i) * time.Second)})
			}
			_, err := s.service.Sync(t.Context(), s.userID, "healthkit", device, reports)
			assert.NoError(t, err)
			_, err = s.service.Streak(t.Context(), s.userID)
			assert.NoError(t, err)
		})
	}
	wg.Wait()
	s.check(7, 7, "only the latest reading reaches the goal, and each day counts once")
}
