package recording

import (
	"math"
	"slices"
	"sort"
	"time"
)

// These rules and values are the app's, in apps/src/features/recording/distance.ts,
// so a recording shows the same distance on the phone that made it and on another
// one. Change both together and regenerate testdata/tracks.json. They only shape the
// stored route and its summary; they never change points, flags or eligibility.
const (
	earthRadius = 6_371_000.0 // meters
	// maxAccuracy drops fixes the device itself reports as more uncertain than this.
	maxAccuracy = 50.0 // meters
	// speedAccuracy is the worst accuracy with which the device's speed is reliable.
	speedAccuracy = 30.0 // meters
	// stillSpeed is slower than anyone walks, so the position only changes because
	// of GPS drift.
	stillSpeed = 0.5 // meters per second
	minMove    = 3.0 // meters
	// minUnsureMove is how far a move without a reliable speed has to be. It also has
	// to be larger than the errors of both fixes.
	minUnsureMove = 5.0 // meters
	// maxSpeed is faster than any runner, so reaching a point this fast means a
	// GPS jump, not movement.
	maxSpeed = 12.0 // meters per second

	// movingSpread and stillSpread say how far a position is expected to change per
	// second, as a variance in square meters.
	movingSpread = 3.0
	stillSpread  = 0.02
	// noiseShare is the part of the reported accuracy that is noise between two
	// fixes, because GPS error drifts slowly.
	noiseShare = 0.2
)

// maxMovingGap and minSpeed count a longer and slower gap between kept points as a
// stop. With weak GPS a slow walk can take longer to show a sure move. Only the
// server measures moving time, for the GPS review.
const (
	maxMovingGap = 30 * time.Second
	minSpeed     = 0.5 // meters per second
)

// processed is the outcome of cleaning a recording's points.
type processed struct {
	points        []Point   // sorted by segment, then time
	kept          []bool    // per point: used for the route
	route         [][]Point // the kept points with their jitter evened out, one line per segment with a move
	meters        float64   // the length of the route
	keptCount     int
	rejected      int // dropped as GPS errors: inaccurate, repeated or impossible fixes
	activeSeconds int
	movingSeconds int
	quality       Quality
}

// process sorts the points by segment and time, drops those that are GPS errors and
// measures the route through the others. Points in different segments are never
// joined, so nothing covered during a pause counts.
func process(points []Point) processed {
	sorted := slices.Clone(points)
	sort.SliceStable(sorted, func(i, j int) bool {
		if sorted[i].Segment != sorted[j].Segment {
			return sorted[i].Segment < sorted[j].Segment
		}
		return sorted[i].RecordedAt.Before(sorted[j].RecordedAt)
	})
	result := processed{points: sorted, kept: make([]bool, len(sorted)), rejected: len(sorted)}
	var active, moving time.Duration
	for first := 0; first < len(sorted); {
		end := first + 1
		for end < len(sorted) && sorted[end].Segment == sorted[first].Segment {
			end++
		}
		active += sorted[end-1].RecordedAt.Sub(sorted[first].RecordedAt)
		fixes := plausibleFixes(sorted, first, end)
		result.rejected -= len(fixes)
		moving += result.trace(fixes)
		first = end
	}
	result.activeSeconds = int(active / time.Second)
	result.movingSeconds = int(moving / time.Second)
	result.quality = quality(sorted, len(result.route), result.rejected)
	return result
}

// plausibleFixes returns the indexes of a segment's points, from first until end,
// without repeated times, weak fixes and jumps. After a jump it follows both places
// until one has more fixes, because the earlier fixes can be the wrong ones, as when
// the first is far off.
func plausibleFixes(points []Point, first, end int) []int {
	var fixes, other []int
	follows := func(track []int, i int) bool {
		previous, p := points[track[len(track)-1]], points[i]
		return distance(previous, p) <= maxSpeed*p.RecordedAt.Sub(previous.RecordedAt).Seconds()
	}
	for i := first; i < end; i++ {
		p := points[i]
		if (i > first && p.RecordedAt.Equal(points[i-1].RecordedAt)) || p.AccuracyMeters > maxAccuracy {
			continue
		}
		switch {
		case len(fixes) == 0 || follows(fixes, i):
			fixes, other = append(fixes, i), nil
			continue
		case len(other) > 0 && follows(other, i):
			other = append(other, i)
		default:
			other = []int{i}
		}
		if len(other) > len(fixes) {
			fixes, other = other, nil
		}
	}
	return fixes
}

// trace adds the route through a segment's plausible fixes and returns its moving time.
func (r *processed) trace(indexes []int) (moving time.Duration) {
	if len(indexes) == 0 {
		return 0
	}
	fixes := make([]Point, len(indexes))
	for i, index := range indexes {
		fixes[i] = r.points[index]
	}
	motions := make([]motion, len(fixes))
	for i := range fixes {
		motions[i] = motionAt(fixes, i)
	}
	smoothed := smooth(fixes, motions)
	last := smoothed[0]
	line := []Point{last}
	r.kept[indexes[0]] = true
	r.keptCount++
	for i := 1; i < len(smoothed); i++ {
		if motions[i] == still {
			continue
		}
		fix := smoothed[i]
		needed := minMove
		if motions[i] == unknown {
			needed = max(minUnsureMove, last.AccuracyMeters+fix.AccuracyMeters)
		}
		meters := distance(last, fix)
		if meters < needed {
			continue
		}
		r.meters += meters
		if elapsed := fix.RecordedAt.Sub(last.RecordedAt); elapsed <= maxMovingGap || meters >= minSpeed*elapsed.Seconds() {
			moving += elapsed
		}
		line = append(line, fix)
		last = fix
		r.kept[indexes[i]] = true
		r.keptCount++
	}
	if len(line) > 1 {
		r.route = append(r.route, line)
	}
	return moving
}

type motion int

const (
	unknown motion = iota // the device gave no reliable speed
	still
	moved
)

// motionAt uses the middle of three neighboring speeds, so one stray reading does not
// start or stop a move.
func motionAt(fixes []Point, i int) motion {
	reliable := func(p Point) bool { return p.SpeedMPS != nil && p.AccuracyMeters <= speedAccuracy }
	if !reliable(fixes[i]) {
		return unknown
	}
	var speeds []float64
	for _, p := range fixes[max(i-1, 0):min(i+2, len(fixes))] {
		if reliable(p) {
			speeds = append(speeds, *p.SpeedMPS)
		}
	}
	slices.Sort(speeds)
	if speeds[(len(speeds)-1)/2] < stillSpeed {
		return still
	}
	return moved
}

// smooth evens out the jitter between fixes with a Kalman filter, first forward and
// then backward so the line does not lag behind.
func smooth(fixes []Point, motions []motion) []Point {
	line := slices.Clone(fixes)
	known, expected := make([]float64, len(line)), make([]float64, len(line))
	for i := range line {
		noise := math.Pow(max(line[i].AccuracyMeters, 3)*noiseShare, 2)
		if i == 0 {
			known[0], expected[0] = noise, noise
			continue
		}
		spread := movingSpread
		if motions[i] == still {
			spread = stillSpread
		}
		expected[i] = known[i-1] + spread*line[i].RecordedAt.Sub(line[i-1].RecordedAt).Seconds()
		trust := expected[i] / (expected[i] + noise)
		line[i].Latitude = line[i-1].Latitude + trust*(line[i].Latitude-line[i-1].Latitude)
		line[i].Longitude = line[i-1].Longitude + trust*(line[i].Longitude-line[i-1].Longitude)
		known[i] = (1 - trust) * expected[i]
	}
	for i := len(line) - 2; i >= 0; i-- {
		trust := known[i] / expected[i+1]
		line[i].Latitude += trust * (line[i+1].Latitude - line[i].Latitude)
		line[i].Longitude += trust * (line[i+1].Longitude - line[i].Longitude)
	}
	return line
}

// quality grades how well the points describe the route: by the share of points
// dropped as errors and by the median reported accuracy.
func quality(points []Point, lines, rejected int) Quality {
	if lines == 0 {
		return QualityNone
	}
	accuracies := make([]float64, len(points))
	for i, p := range points {
		accuracies[i] = p.AccuracyMeters
	}
	slices.Sort(accuracies)
	median := accuracies[len(accuracies)/2]
	share := float64(rejected) / float64(len(points))
	switch {
	case share <= 0.1 && median <= 15:
		return QualityGood
	case share > 0.3 || median > 30:
		return QualityPoor
	default:
		return QualityFair
	}
}

// distance is the great-circle distance between two points in meters.
func distance(a, b Point) float64 {
	lat1, lat2 := a.Latitude*math.Pi/180, b.Latitude*math.Pi/180
	dLat := lat2 - lat1
	dLng := (b.Longitude - a.Longitude) * math.Pi / 180
	h := math.Sin(dLat/2)*math.Sin(dLat/2) + math.Cos(lat1)*math.Cos(lat2)*math.Sin(dLng/2)*math.Sin(dLng/2)
	return 2 * earthRadius * math.Asin(math.Min(1, math.Sqrt(h)))
}
