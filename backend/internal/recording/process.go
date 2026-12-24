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
	// so GPS jitter does not add distance.
	minStep = 3.0 // meters
	// maxMovingGap counts a longer gap between kept points as a pause.
	maxMovingGap = 30 * time.Second
)

const earthRadius = 6_371_008.8 // meters, the mean radius

// processed is the outcome of cleaning a recording's points.
type processed struct {
	points        []Point // sorted by segment, then time
	kept          []bool  // per point: used for the route
	keptCount     int
	lines         int // segments with at least two kept points, each one line of the route
	activeSeconds int
	movingSeconds int
	quality       Quality
}

// process sorts the points by segment and time and keeps those that form a
// plausible route. Within a segment it drops repeated times, fixes worse than
// maxAccuracy, jumps faster than maxSpeed, and points within minStep of the last
// kept point. Points in different segments are never joined, so nothing covered
// during a pause counts.
//
// A jump may mean the kept points are wrong rather than the new one, as when the
// first fix of a segment is far off. Rejected jumps that agree with each other
// form a candidate track. Each track counts the fixes that agree with it, still
// ones included; once the candidate has more, the kept points are dropped and
// the candidate is kept instead.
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
	// The kept track and the candidate track of the current segment, with the
	// moving time each adds.
	var track, candidate []int
	var trackMoving, candidateMoving time.Duration
	var trackVotes, candidateVotes int
	first := 0
	endSegment := func(end int) {
		if end > first {
			active += sorted[end-1].RecordedAt.Sub(sorted[first].RecordedAt)
		}
		if len(track) >= 2 {
			result.lines++
		}
		for _, k := range track {
			result.kept[k] = true
		}
		moving += trackMoving
		rejected += len(candidate)
		track, candidate, trackMoving, candidateMoving, first = nil, nil, 0, 0, end
		trackVotes, candidateVotes = 0, 0
	}
	for i, p := range sorted {
		if i > 0 && p.Segment != sorted[i-1].Segment {
			endSegment(i)
		}
		if (i > first && p.RecordedAt.Equal(sorted[i-1].RecordedAt)) || p.AccuracyMeters > maxAccuracy {
			rejected++
			continue
		}
		if len(track) == 0 {
			track, trackVotes = append(track, i), 1
			continue
		}
		last := sorted[track[len(track)-1]]
		step, elapsed := distance(last, p), p.RecordedAt.Sub(last.RecordedAt)
		if step <= maxSpeed*elapsed.Seconds() {
			// The point continues the kept track, so any candidate was a glitch.
			rejected += len(candidate)
			candidate, candidateMoving, candidateVotes = nil, 0, 0
			trackVotes++
			if step < minStep {
				continue
			}
			if elapsed <= maxMovingGap {
				trackMoving += elapsed
			}
			track = append(track, i)
			continue
		}
		// A jump: start or extend a candidate track.
		if len(candidate) == 0 {
			candidate, candidateVotes = append(candidate, i), 1
		} else {
			prev := sorted[candidate[len(candidate)-1]]
			step, elapsed := distance(prev, p), p.RecordedAt.Sub(prev.RecordedAt)
			switch {
			case step > maxSpeed*elapsed.Seconds():
				rejected += len(candidate)
				candidate, candidateMoving, candidateVotes = []int{i}, 0, 1
			case step < minStep:
				candidateVotes++ // standing still where the candidate is
			default:
				candidateVotes++
				if elapsed <= maxMovingGap {
					candidateMoving += elapsed
				}
				candidate = append(candidate, i)
			}
		}
		if candidateVotes > trackVotes {
			rejected += len(track)
			track, trackMoving, trackVotes = candidate, candidateMoving, candidateVotes
			candidate, candidateMoving, candidateVotes = nil, 0, 0
		}
	}
	endSegment(len(sorted))
	for _, kept := range result.kept {
		if kept {
			result.keptCount++
		}
	}
	result.activeSeconds = int(active / time.Second)
	result.movingSeconds = int(moving / time.Second)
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
