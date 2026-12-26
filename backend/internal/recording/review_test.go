package recording

import (
	"encoding/json"
	"slices"
	"testing"
	"time"

	"github.com/Andyvo1009/w2e/backend/internal/activity"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestRecordingSignals(t *testing.T) {
	for name, c := range map[string]struct {
		summary       Summary
		speed         *float64
		tooFast       bool
		share         *float64
		tooManyErrors bool
	}{
		"a brisk walk": {
			summary: Summary{DistanceMeters: 1740, MovingSeconds: 600, PointsReceived: 200, PointsRejected: 60},
			speed:   ptr(2.9), share: ptr(0.3),
		},
		"many GPS errors": {
			summary: Summary{DistanceMeters: 1860, MovingSeconds: 600, PointsReceived: 200, PointsRejected: 62},
			speed:   ptr(3.1), share: ptr(0.31), tooManyErrors: true,
		},
		"a fast run": {
			summary: Summary{DistanceMeters: 3540, MovingSeconds: 600, PointsReceived: 19, PointsRejected: 19},
			speed:   ptr(5.9),
		},
		"motorbike speed": {
			summary: Summary{DistanceMeters: 3660, MovingSeconds: 600},
			speed:   ptr(6.1), tooFast: true,
		},
		"a slow walk with a ride": {
			summary: Summary{DistanceMeters: 700, MovingSeconds: 500, RideMeters: 450, RideSeconds: 30},
			speed:   ptr(15), tooFast: true,
		},
		"a ride too short to judge": {
			summary: Summary{DistanceMeters: 700, MovingSeconds: 500, RideMeters: 435, RideSeconds: 29},
			speed:   ptr(1.4),
		},
		"too short to judge": {
			summary: Summary{DistanceMeters: 500, MovingSeconds: 59, PointsReceived: 19, PointsRejected: 19},
		},
	} {
		t.Run(name, func(t *testing.T) {
			signals := RecordingSignals(c.summary)
			assertNear(t, c.speed, signals.Speed)
			assert.Equal(t, c.tooFast, signals.TooFast)
			assertNear(t, c.share, signals.RejectedShare)
			assert.Equal(t, c.tooManyErrors, signals.TooManyErrors)
		})
	}
}

func TestKindOf(t *testing.T) {
	assert.Equal(t, KindWalk, kindOf(1200, 600), "2 m/s is still a walk")
	assert.Equal(t, KindRun, kindOf(1201, 600))
	assert.Equal(t, KindWalk, kindOf(99, 10), "too short to tell")
	assert.Equal(t, KindRun, kindOf(100, 10))
	assert.Equal(t, KindWalk, kindOf(0, 0))
}

func TestDaySignal(t *testing.T) {
	perStep, tooFar, ok := DaySignal(1500, 1000)
	assert.True(t, ok)
	assert.False(t, tooFar, "a 1.5 m stride is still on foot")
	assert.InDelta(t, 1.5, perStep, 1e-9)

	perStep, tooFar, ok = DaySignal(10_000, 2_000)
	assert.True(t, ok)
	assert.True(t, tooFar)
	assert.InDelta(t, 5, perStep, 1e-9)

	_, _, ok = DaySignal(499, 10)
	assert.False(t, ok, "too little distance to judge")
	_, _, ok = DaySignal(5000, 0)
	assert.False(t, ok, "a day without steps claims nothing")
}

func TestDay(t *testing.T) {
	assert.Equal(t, time.Date(2026, 12, 25, 0, 0, 0, 0, time.UTC), Day(time.Date(2026, 12, 24, 17, 0, 0, 0, time.UTC)), "midnight in Vietnam")
	assert.Equal(t, time.Date(2026, 12, 24, 0, 0, 0, 0, time.UTC), Day(time.Date(2026, 12, 24, 16, 59, 0, 0, time.UTC)))
	assert.True(t, time.Date(2026, 12, 24, 17, 0, 0, 0, time.UTC).Equal(dayEnd(time.Date(2026, 12, 24, 0, 0, 0, 0, time.UTC))))
}

func TestProcessCountsGPSErrors(t *testing.T) {
	points := walk(30)
	for i := 3; i < 9; i++ {
		points[i].AccuracyMeters = 80
	}
	points[20].Longitude += 0.01 // a jump
	still := points[29]
	still.RecordedAt = still.RecordedAt.Add(5 * time.Second)
	points = append(points, still) // standing still is not an error
	assert.Equal(t, 7, process(points).rejected)
}

func TestReviewRaisesGPSFlags(t *testing.T) {
	ctx := t.Context()
	pool := testPool(t)
	activityService, err := activity.NewService(activity.NewPostgresRepo(pool), nil, nil)
	require.NoError(t, err)
	service := NewService(NewPostgresRepo(pool), activityService)
	walker, other := createUser(t, pool), createUser(t, pool)
	now := time.Now()
	recent := now.Add(-3 * time.Hour).UTC().Truncate(time.Second)

	// A "walk" at 10 m/s for two minutes: a ride, not a walk.
	ride := make([]Point, 41)
	for i := range ride {
		ride[i] = Point{RecordedAt: recent.Add(time.Duration(i) * 3 * time.Second), Latitude: 10.7769 + float64(i)*30/111_195,
			Longitude: 106.7009, AccuracyMeters: 8, Segment: 1}
	}
	rideSummary, err := service.Save(ctx, walker, upload(ride, recent))
	require.NoError(t, err)

	// Half of the points are inaccurate.
	noisy := shift(walk(30), recent)
	for i := 0; i < 30; i += 2 {
		noisy[i].AccuracyMeters = 80
	}
	noisySummary, err := service.Save(ctx, walker, upload(noisy, recent))
	require.NoError(t, err)
	assert.EqualValues(t, 15, noisySummary.PointsRejected)

	// Two days ago: 1 km recorded against 500 steps synced after the day ended.
	day := Day(now.Add(-48 * time.Hour))
	started := time.Date(day.Year(), day.Month(), day.Day(), 8, 0, 0, 0, vietnam)
	far := make([]Point, 101)
	for i := range far {
		far[i] = Point{RecordedAt: started.Add(time.Duration(i) * 7 * time.Second), Latitude: 10.7769 + float64(i)*10/111_195,
			Longitude: 106.7009, AccuracyMeters: 5, Segment: 1}
	}
	_, err = service.Save(ctx, walker, upload(far, started))
	require.NoError(t, err)
	_, err = pool.Exec(ctx, `INSERT INTO step_reports (user_id, day, source, device_id, steps, observed_at)
		VALUES ($1, $2, 'healthkit', gen_random_uuid(), 500, NOW())`, walker, day)
	require.NoError(t, err)

	// The other user's day has too few steps too, but the phone last synced
	// before the day ended, so more steps may still come.
	_, err = service.Save(ctx, other, upload(far, started))
	require.NoError(t, err)
	_, err = pool.Exec(ctx, `INSERT INTO step_reports (user_id, day, source, device_id, steps, observed_at, received_at)
		VALUES ($1, $2, 'healthkit', gen_random_uuid(), 500, $3, $3)`, other, day, started.Add(time.Hour))
	require.NoError(t, err)

	require.NoError(t, service.Review(ctx))
	require.NoError(t, service.Review(ctx), "reviewing again is safe")

	flags, err := activityService.UserFlags(ctx, walker, 10)
	require.NoError(t, err)
	byRule := map[activity.Rule]activity.Flag{}
	for _, f := range flags {
		byRule[f.Rule] = f
	}
	require.Len(t, flags, 3, "one flag per rule and day")

	speed := byRule[activity.RuleGPSSpeed]
	require.NotNil(t, speed.RecordingID)
	assert.Equal(t, rideSummary.ID, *speed.RecordingID)
	require.NotNil(t, speed.Measured)
	assert.InDelta(t, 10, *speed.Measured, 0.3)
	assert.True(t, speed.Day.Equal(Day(recent)))

	errorsFlag := byRule[activity.RuleGPSErrors]
	require.NotNil(t, errorsFlag.Measured)
	assert.InDelta(t, 0.5, *errorsFlag.Measured, 1e-9)

	distance := byRule[activity.RuleGPSDistance]
	assert.Nil(t, distance.RecordingID)
	require.NotNil(t, distance.Measured)
	assert.InDelta(t, 2, *distance.Measured, 0.05, "1 km over 500 steps")
	assert.EqualValues(t, 500, distance.Steps)
	assert.True(t, distance.Day.Equal(day))

	otherFlags, err := activityService.UserFlags(ctx, other, 10)
	require.NoError(t, err)
	assert.Empty(t, otherFlags, "a day is judged only once its steps are final")

	// A ride between two walks is left out of the distance, but still raises a flag.
	rider := createUser(t, pool)
	mixed := shift(fixes(0, 5, slices.Concat(steps(30, 0, 4.2), steps(20, 166.8, 45), steps(30, 1026, 4.2))...), recent)
	mixedSummary, err := service.Save(ctx, rider, upload(mixed, recent))
	require.NoError(t, err)
	assert.InDelta(t, 244, mixedSummary.DistanceMeters, 30, "without the 855 m ridden")
	saved, err := service.Recording(ctx, rider, mixedSummary.ID)
	require.NoError(t, err)
	var route struct{ Coordinates [][][]float64 }
	require.NoError(t, json.Unmarshal(saved.Route, &route))
	assert.Len(t, route.Coordinates, 2, "the walks are not joined")
	require.NoError(t, service.Review(ctx))
	flags, err = activityService.UserFlags(ctx, rider, 10)
	require.NoError(t, err)
	require.Len(t, flags, 1)
	assert.Equal(t, activity.RuleGPSSpeed, flags[0].Rule)
	assert.InDelta(t, 15, *flags[0].Measured, 0.1)

	// The flag stays when the user deletes the recording.
	require.NoError(t, service.Delete(ctx, walker, rideSummary.ID))
	flags, err = activityService.UserFlags(ctx, walker, 10)
	require.NoError(t, err)
	for _, f := range flags {
		if f.Rule == activity.RuleGPSSpeed {
			assert.Nil(t, f.RecordingID)
		}
	}
}

func ptr(value float64) *float64 { return &value }

func assertNear(t *testing.T, want, got *float64) {
	t.Helper()
	if want == nil {
		assert.Nil(t, got)
		return
	}
	require.NotNil(t, got)
	assert.InDelta(t, *want, *got, 1e-9)
}
