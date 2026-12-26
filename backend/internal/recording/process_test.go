package recording

import (
	"math"
	"slices"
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
			AccuracyMeters: 5,
			Segment:        1,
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
		assert.Equal(t, 1, len(p.route))
		assert.Equal(t, 60, p.activeSeconds)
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

	t.Run("a pause starts a new line and its time is left out", func(t *testing.T) {
		// Walk 5 points, pause 10 minutes while moving about 500 m, walk 5 more.
		points := walk(10)
		for i := 5; i < 10; i++ {
			points[i].Segment = 2
			points[i].RecordedAt = points[i].RecordedAt.Add(10 * time.Minute)
			points[i].Latitude += 0.0045
		}
		p := process(points)
		assert.Equal(t, 10, p.keptCount, "the first point after the pause is no GPS jump")
		assert.Equal(t, 2, len(p.route))
		assert.Equal(t, 40, p.activeSeconds, "two segments of 20 s each")
		assert.Equal(t, 40, p.movingSeconds)
		assert.Equal(t, QualityGood, p.quality)
	})

	t.Run("segments are ordered by number, then time", func(t *testing.T) {
		points := walk(4)
		points[0].Segment, points[1].Segment = 2, 2
		points[0].RecordedAt, points[1].RecordedAt = start.Add(time.Hour), start.Add(time.Hour+5*time.Second)
		p := process(points)
		require.Len(t, p.points, 4)
		assert.Equal(t, []int{1, 1, 2, 2}, []int{p.points[0].Segment, p.points[1].Segment, p.points[2].Segment, p.points[3].Segment})
	})

	t.Run("a segment of one point adds no line", func(t *testing.T) {
		points := walk(4)
		points[3].Segment = 2
		p := process(points)
		assert.Equal(t, 1, len(p.route))
		assert.Equal(t, 10, p.activeSeconds)
	})

	t.Run("a wrong first fix is dropped, not the walk after it", func(t *testing.T) {
		points := walk(40)
		points[0].Longitude += 0.02 // about 2 km off
		points[0].AccuracyMeters = 40
		p := process(points)
		assert.False(t, p.kept[0])
		assert.Equal(t, 39, p.keptCount)
		assert.Equal(t, 190, p.movingSeconds)
		assert.Equal(t, QualityGood, p.quality)
	})

	t.Run("a wrong first fix of a later segment is dropped too", func(t *testing.T) {
		points := walk(20)
		for i := 10; i < 20; i++ {
			points[i].Segment = 2
		}
		points[10].Latitude += 0.02
		points[11].Latitude += 0.02 // two bad fixes that agree, then good ones
		p := process(points)
		assert.False(t, p.kept[10])
		assert.False(t, p.kept[11])
		assert.Equal(t, 18, p.keptCount)
		assert.Equal(t, 2, len(p.route))
	})

	t.Run("a wrong first fix is dropped when the walk starts standing still", func(t *testing.T) {
		for _, c := range []struct {
			offset float64 // degrees of longitude
			still  int     // fixes 3 s apart before walking
		}{{0.0027, 20}, {0.009, 40}, {0.009, 4}} {
			points := []Point{{RecordedAt: start, Latitude: 10.7769, Longitude: 106.7009 + c.offset, AccuracyMeters: 40, Segment: 1}}
			at := start
			for range c.still {
				at = at.Add(3 * time.Second)
				points = append(points, Point{RecordedAt: at, Latitude: 10.7769, Longitude: 106.7009, AccuracyMeters: 5, Segment: 1})
			}
			for i := 1; i <= 30; i++ {
				at = at.Add(3 * time.Second)
				points = append(points, Point{RecordedAt: at, Latitude: 10.7769 + float64(i)*0.0001, Longitude: 106.7009, AccuracyMeters: 5, Segment: 1})
			}
			p := process(points)
			assert.False(t, p.kept[0], "offset %v, still %d", c.offset, c.still)
			assert.Equal(t, 31, p.keptCount, "the first still fix and the 30 walking ones")
			walked := 0.0
			var last *Point
			for i := range p.points {
				if p.kept[i] {
					if last != nil {
						walked += distance(*last, p.points[i])
					}
					last = &p.points[i]
				}
			}
			assert.InDelta(t, 30*11.06, walked, 2)
		}
	})

	t.Run("a glitch while standing still does not replace the track", func(t *testing.T) {
		points := walk(3)
		at := points[2].RecordedAt
		for range 20 {
			at = at.Add(3 * time.Second)
			still := points[2]
			still.RecordedAt = at
			points = append(points, still)
		}
		for i := 0; i < 2; i++ {
			at = at.Add(3 * time.Second)
			glitch := points[2]
			glitch.RecordedAt, glitch.Longitude = at, glitch.Longitude+0.01
			points = append(points, glitch)
		}
		p := process(points)
		assert.Equal(t, 3, p.keptCount)
		assert.True(t, p.kept[0])
	})

	t.Run("a glitch mid-walk does not replace the walk", func(t *testing.T) {
		points := walk(30)
		for i := 10; i < 13; i++ {
			points[i].Longitude += 0.01 // three agreeing fixes 1 km off
		}
		p := process(points)
		assert.Equal(t, 27, p.keptCount)
		for i := 10; i < 13; i++ {
			assert.False(t, p.kept[i])
		}
		assert.True(t, p.kept[29])
	})

	t.Run("a ride is left out and splits the line", func(t *testing.T) {
		// 10 fixes walked, 12 ridden at 15 m/s, and 10 walked, 3 seconds apart.
		meters := slices.Concat(steps(10, 0, 4.2), steps(12, 82.8, 45), steps(10, 582, 4.2))
		p := process(fixes(0, 5, meters...))
		assert.InDelta(t, 75, p.meters, 8)
		assert.Len(t, p.route, 2)
		assert.Equal(t, 1, p.route[0][0].Segment)
		assert.Equal(t, 2, p.route[1][0].Segment)
		assert.InDelta(t, 540, p.ridden.meters, 1)
		assert.Equal(t, 36*time.Second, p.ridden.duration)
		assert.Zero(t, p.rejected, "a ride is no GPS error")
		assert.Less(t, p.movingSeconds, 60)
	})

	t.Run("a gap crossed by riding is left out", func(t *testing.T) {
		for _, c := range []struct {
			speed float64 // meters a second across 90 seconds without a signal
			lines int
			want  float64
		}{{13, 2, 160}, {8, 2, 160}, {5, 1, 610}} {
			points := slices.Concat(fixes(0, 5, steps(20, 0, 4.2)...), fixes(147, 5, steps(20, 79.8+90*c.speed, 4.2)...))
			p := process(points)
			assert.Len(t, p.route, c.lines, "%v m/s", c.speed)
			assert.InDelta(t, c.want, p.meters, 35, "%v m/s", c.speed)
			assert.Zero(t, p.ridden, "a lost signal is no evidence")
		}
	})

	t.Run("jumps are no ride", func(t *testing.T) {
		points := walk(30)
		points[10].Longitude += 0.01
		points[12].Longitude -= 0.01
		assert.Zero(t, process(points).ridden)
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

// fixes returns a fix every 3 seconds from the given second, at each distance north
// of the start in meters.
func fixes(second int, accuracy float64, meters ...float64) []Point {
	points := make([]Point, len(meters))
	for i, m := range meters {
		points[i] = Point{
			RecordedAt:     start.Add(time.Duration(second+3*i) * time.Second),
			Latitude:       10.7769 + m/111_195,
			Longitude:      106.7009,
			AccuracyMeters: accuracy,
			Segment:        1,
		}
	}
	return points
}

// steps returns n distances from the first, each by meters further than the last.
func steps(n int, first, by float64) []float64 {
	meters := make([]float64, n)
	for i := range meters {
		meters[i] = first + by*float64(i)
	}
	return meters
}

// drift returns n distances that move back and forth between first and first+by.
func drift(n int, first, by float64) []float64 {
	meters := make([]float64, n)
	for i := range meters {
		meters[i] = first + by*float64(i%2)
	}
	return meters
}

func length(p processed) float64 {
	total, last := 0.0, -1
	for i, kept := range p.kept {
		if !kept {
			continue
		}
		if last >= 0 && p.points[last].Segment == p.points[i].Segment {
			total += distance(p.points[last], p.points[i])
		}
		last = i
	}
	return total
}

func TestProcessDistance(t *testing.T) {
	join := func(parts ...[]float64) []float64 { return slices.Concat(parts...) }
	for name, c := range map[string]struct {
		accuracy float64
		meters   []float64
		want     float64
		moving   int // seconds
		slack    int // seconds allowed either way: a stretch that starts in a stop counts as stopped
	}{
		"walk":                     {8, steps(101, 0, 4.2), 420, 300, 10},
		"slow walk":                {8, steps(201, 0, 1.8), 360, 600, 20},
		"run":                      {8, steps(101, 0, 10.5), 1050, 300, 10},
		"walk with weak GPS":       {45, steps(201, 0, 4.2), 840, 600, 70},
		"standing with 2 m drift":  {8, drift(200, 0, 2), 0, 0, 0},
		"standing with 3 m drift":  {8, drift(200, 0, 3), 0, 0, 0},
		"standing with 7 m drift":  {8, drift(200, 0, 7), 0, 0, 0},
		"weak GPS with 30 m drift": {40, drift(200, 0, 30), 0, 0, 0},
		"a stop mid-walk":          {8, join(steps(51, 0, 4.2), drift(100, 210, 3), steps(51, 210, 4.2)), 420, 300, 25},
		"a wrong fix after standing still": {
			8, join(drift(20, 0, 2), []float64{300}, drift(20, 0, 2), steps(101, 0, 4.2)), 420, 300, 25,
		},
		"three wrong fixes after a stop mid-walk": {
			8, join(steps(51, 0, 4.2), drift(40, 210, 2), steps(3, 1210, 12), drift(20, 210, 2), steps(51, 210, 4.2)), 420, 300, 25,
		},
		"wrong fixes while standing until the end": {
			8, join(drift(20, 0, 2), steps(3, 1000, 12), drift(100, 0, 2)), 0, 0, 0,
		},
		"a wrong first fix, then standing with drift": {
			8, join([]float64{-300}, drift(20, 0, 3), steps(101, 0, 4.2)), 420, 300, 25,
		},
	} {
		t.Run(name, func(t *testing.T) {
			p := process(fixes(0, c.accuracy, c.meters...))
			// The last stretch counts only once it is longer than the errors of two fixes.
			assert.InDelta(t, c.want, length(p), 2*c.accuracy+5)
			assert.InDelta(t, c.moving, p.movingSeconds, float64(c.slack))
		})
	}

	t.Run("standing with drift in every direction", func(t *testing.T) {
		points := fixes(0, 8, make([]float64, 200)...)
		for i := range points {
			points[i].Latitude += float64(i%2*8-4) / 111_195
			points[i].Longitude += float64(i/2%2*8-4) / 109_230
		}
		p := process(points)
		assert.Zero(t, length(p))
		assert.Zero(t, p.movingSeconds)
		assert.Equal(t, QualityNone, p.quality, "no move means no route")
	})

	t.Run("two agreeing wrong first fixes, then standing", func(t *testing.T) {
		p := process(fixes(0, 8, join([]float64{-300, -300}, drift(20, 0, 2), steps(101, 0, 4.2))...))
		assert.False(t, p.kept[0])
		assert.InDelta(t, 420, length(p), 21)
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
		"segment zero":        func(u *Upload) { u.Points[0].Segment = 0 },
		"too many segments":   func(u *Upload) { u.Points[0].Segment = maxSegments + 1 },
		"altitude":            func(u *Upload) { u.Points[0].AltitudeMeters = &nan },
		"speed":               func(u *Upload) { u.Points[0].SpeedMPS = &negative },
		"active seconds":      func(u *Upload) { seconds := 3601; u.ActiveSeconds = &seconds },
	} {
		t.Run(name, func(t *testing.T) {
			upload := valid()
			change(&upload)
			assert.ErrorIs(t, service.validate(upload), ErrInvalid)
		})
	}
}
