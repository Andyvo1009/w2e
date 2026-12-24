package recording

import (
	"math"
	"slices"
	"sort"
	"time"
)

// Processing defaults. They only shape the stored route and its summary; they
// never change points, flags or eligibility.
const (
	// maxAccuracy drops fixes the device itself reports as this uncertain or worse.
	maxAccuracy = 50.0 // meters
	// maxSpeed is faster than any runner, so reaching a point this fast means a
	// GPS jump, not movement.
	maxSpeed = 12.0 // meters per second
	// minStep treats a point this close to the last kept one as standing still,
	// however accurate the device says it is.
	minStep = 5.0 // meters
	// maxMovingGap and minSpeed count a longer and slower gap between kept points
	// as a stop. With weak GPS a slow walk can take longer to show a sure move.
	maxMovingGap = 30 * time.Second
	minSpeed     = 0.5 // meters per second
)

const earthRadius = 6_371_008.8 // meters, the mean radius

// processed is the outcome of cleaning a recording's points.
type processed struct {
	points        []Point // sorted by segment, then time
	kept          []bool  // per point: used for the route
	keptCount     int
	rejected      int // dropped as GPS errors: inaccurate, repeated or impossible fixes
	lines         int // segments with at least two kept points, each one line of the route
	activeSeconds int
	movingSeconds int
	quality       Quality
}

// track is a run of fixes in one segment that agree with each other.
type track struct {
	kept   []int // the fixes that form the route
	latest int   // the newest fix that agrees, standing still included
	fixes  int   // how many fixes agree, standing still included
	moving time.Duration
}

func newTrack(i int) *track {
	return &track{kept: []int{i}, latest: i, fixes: 1}
}

// extend adds fix i to the track, or returns false when reaching it would be a jump.
func (t *track) extend(points []Point, i int) bool {
	p, last, latest := points[i], points[t.kept[len(t.kept)-1]], points[t.latest]
	if step := distance(last, p); step >= minMove(last, p) {
		// Speed is measured from the newest fix. From the last kept one, a jump
		// after standing still would look slow.
		if distance(latest, p) > maxSpeed*p.RecordedAt.Sub(latest.RecordedAt).Seconds() {
			return false
		}
		if elapsed := p.RecordedAt.Sub(last.RecordedAt); elapsed <= maxMovingGap || step >= minSpeed*elapsed.Seconds() {
			t.moving += elapsed
		}
		t.kept = append(t.kept, i)
	}
	t.latest = i
	t.fixes++
	return true
}

// minMove is how far p must be from the last kept fix to count as a move: further
// than the errors of both fixes, because GPS drifts while someone stands still.
func minMove(last, p Point) float64 {
	return max(minStep, last.AccuracyMeters+p.AccuracyMeters)
}

// process sorts the points by segment and time and keeps those that form a
// plausible route. Within a segment it drops repeated times, fixes worse than
// maxAccuracy, jumps faster than maxSpeed, and points too close to the last kept
// one to be sure of a move. Points in different segments are never joined, so
// nothing covered during a pause counts.
//
// A jump may mean the kept points are wrong rather than the new one, as when the
// first fix of a segment is far off. Rejected jumps that agree with each other
// form a candidate track. Once more fixes agree with the candidate than with the
// kept track, the candidate is kept instead.
func process(points []Point) processed {
	sorted := slices.Clone(points)
	sort.SliceStable(sorted, func(i, j int) bool {
		if sorted[i].Segment != sorted[j].Segment {
			return sorted[i].Segment < sorted[j].Segment
		}
		return sorted[i].RecordedAt.Before(sorted[j].RecordedAt)
	})
	result := processed{points: sorted, kept: make([]bool, len(sorted))}

	var rejected int
	var moving, active time.Duration
	var current, candidate *track // of the current segment
	reject := func(t *track) {
		if t != nil {
			rejected += t.fixes
		}
	}
	first := 0
	endSegment := func(end int) {
		if end > first {
			active += sorted[end-1].RecordedAt.Sub(sorted[first].RecordedAt)
		}
		if current != nil {
			if len(current.kept) >= 2 {
				result.lines++
			}
			for _, k := range current.kept {
				result.kept[k] = true
			}
			result.keptCount += len(current.kept)
			moving += current.moving
		}
		reject(candidate)
		current, candidate, first = nil, nil, end
	}
	for i, p := range sorted {
		if i > 0 && p.Segment != sorted[i-1].Segment {
			endSegment(i)
		}
		if (i > first && p.RecordedAt.Equal(sorted[i-1].RecordedAt)) || p.AccuracyMeters > maxAccuracy {
			rejected++
			continue
		}
		if current == nil {
			current = newTrack(i)
			continue
		}
		if current.extend(sorted, i) {
			// The point continues the kept track, so any candidate was a glitch.
			reject(candidate)
			candidate = nil
			continue
		}
		if candidate == nil || !candidate.extend(sorted, i) {
			reject(candidate)
			candidate = newTrack(i)
		}
		if candidate.fixes > current.fixes {
			reject(current)
			current, candidate = candidate, nil
		}
	}
	endSegment(len(sorted))
	result.activeSeconds = int(active / time.Second)
	result.movingSeconds = int(moving / time.Second)
	result.rejected = rejected
	result.quality = quality(sorted, result.lines, rejected)
	return result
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
