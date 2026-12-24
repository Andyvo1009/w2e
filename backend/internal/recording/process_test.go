package recording

import (
	"math"
	"testing"
	"time"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

var start = time.Date(2026, 12, 24, 0, 0, 0, 0, time.UTC)

// walk returns n good fixes heading north from central Ho Chi Minh City, about
// 11 meters every 5 seconds, a brisk walk.
func walk(n int) []Point {
	points := make([]Point, n)
	for i := range points {
		points[i] = Point{
			RecordedAt:     start.Add(time.Duration(i) * 5 * time.Second),
			Latitude:       10.7769 + float64(i)*0.0001,
			Longitude:      106.7009,
			AccuracyMeters: 8,
		}
	}
	return points
}

func TestDistance(t *testing.T) {
	a := Point{Latitude: 10.7769, Longitude: 106.7009}
	b := Point{Latitude: 10.7779, Longitude: 106.7009}
	assert.InDelta(t, 111.2, distance(a, b), 0.1, "a thousandth of a degree of latitude is about 111 m")
	assert.Zero(t, distance(a, a))
}

func TestProcess(t *testing.T) {
	t.Run("a clean walk keeps every point", func(t *testing.T) {
		p := process(walk(13))
		assert.Equal(t, 13, p.keptCount)
		assert.Equal(t, 60, p.movingSeconds)
		assert.Equal(t, QualityGood, p.quality)
	})

	t.Run("points are sorted and repeated times dropped", func(t *testing.T) {
		points := walk(5)
		points[1], points[3] = points[3], points[1]
		points = append(points, points[2])
		p := process(points)
		require.Len(t, p.points, 6)
		for i := 1; i < len(p.points); i++ {
			assert.False(t, p.points[i].RecordedAt.Before(p.points[i-1].RecordedAt))
		}
		assert.Equal(t, 5, p.keptCount, "the repeated fix should be dropped")
	})

	t.Run("inaccurate fixes and jumps are dropped", func(t *testing.T) {
		points := walk(20)
		points[5].AccuracyMeters = 120
		points[9].Longitude += 0.01 // about 1 km away and back within 10 seconds
		p := process(points)
		assert.False(t, p.kept[5])
		assert.False(t, p.kept[9])
		assert.Equal(t, 18, p.keptCount)
		assert.Equal(t, 95, p.movingSeconds, "the time across dropped fixes still counts as moving")
		assert.Equal(t, QualityGood, p.quality, "2 of 20 dropped is still good")
	})

	t.Run("standing still adds no distance or moving time", func(t *testing.T) {
		points := walk(3)
		for i := range 30 {
			jitter := points[2]
			jitter.RecordedAt = points[2].RecordedAt.Add(time.Duration(i+1) * 5 * time.Second)
			jitter.Latitude += 0.00001 * float64(i%2) // about 1 m back and forth
			points = append(points, jitter)
		}
		next := points[2]
		next.RecordedAt = points[len(points)-1].RecordedAt.Add(5 * time.Second)
		next.Latitude += 0.0001
		points = append(points, next)
		p := process(points)
		assert.Equal(t, 4, p.keptCount)
		assert.Equal(t, 10, p.movingSeconds, "a 155 s stop should count as a pause")
	})

	t.Run("quality", func(t *testing.T) {
		assert.Equal(t, QualityNone, process(nil).quality)
		assert.Equal(t, QualityNone, process(walk(1)).quality)

		fair := walk(10)
		for i := range fair {
			fair[i].AccuracyMeters = 20
		}
		assert.Equal(t, QualityFair, process(fair).quality, "a 20 m median accuracy is fair")

		poor := walk(10)
		for i := 0; i < 10; i += 2 {
			poor[i].AccuracyMeters = 80
		}
		assert.Equal(t, QualityPoor, process(poor).quality, "half the fixes dropped is poor")
	})
}

func TestValidate(t *testing.T) {
	service := &Service{now: func() time.Time { return start.Add(2 * time.Hour) }}
	valid := func() Upload {
		return Upload{ID: "00000000-0000-4000-8000-000000000001", Kind: KindWalk, StartedAt: start, EndedAt: start.Add(time.Hour), Points: walk(3)}
	}
	require.NoError(t, service.validate(valid()))
	require.NoError(t, service.validate(Upload{ID: valid().ID, Kind: KindRun, StartedAt: start, EndedAt: start.Add(time.Minute)}), "a recording may have no points")

	nan, negative := math.NaN(), -1.0
	for name, change := range map[string]func(*Upload){
		"bad id":             func(u *Upload) { u.ID = "walk-1" },
		"bad kind":           func(u *Upload) { u.Kind = "cycle" },
		"ends before start":  func(u *Upload) { u.EndedAt = u.StartedAt },
		"longer than a day":  func(u *Upload) { u.EndedAt = u.StartedAt.Add(25 * time.Hour) },
		"ends in the future": func(u *Upload) { u.StartedAt, u.EndedAt = start.Add(2*time.Hour), start.Add(3*time.Hour) },
		"too old": func(u *Upload) {
			u.StartedAt, u.EndedAt = start.Add(-40*24*time.Hour), start.Add(-40*24*time.Hour+time.Hour)
		},
		"too many points":     func(u *Upload) { u.Points = make([]Point, MaxPoints+1) },
		"latitude":            func(u *Upload) { u.Points[0].Latitude = 91 },
		"longitude":           func(u *Upload) { u.Points[0].Longitude = nan },
		"accuracy":            func(u *Upload) { u.Points[0].AccuracyMeters = 0 },
		"point before start":  func(u *Upload) { u.Points[0].RecordedAt = start.Add(-2 * time.Minute) },
		"point after the end": func(u *Upload) { u.Points[0].RecordedAt = start.Add(time.Hour + 2*time.Minute) },
		"altitude":            func(u *Upload) { u.Points[0].AltitudeMeters = &nan },
		"speed":               func(u *Upload) { u.Points[0].SpeedMPS = &negative },
	} {
		t.Run(name, func(t *testing.T) {
			upload := valid()
			change(&upload)
			assert.ErrorIs(t, service.validate(upload), ErrInvalid)
		})
	}
}
