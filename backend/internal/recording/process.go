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
	points        []Point // sorted by time
	kept          []bool  // per point: used for the route
	keptCount     int
	movingSeconds int
	quality       Quality
}

// process sorts the points by time and keeps those that form a plausible route.
// It drops repeated times, fixes worse than maxAccuracy, jumps faster than
// maxSpeed, and points within minStep of the last kept point.
func process(points []Point) processed {
	sorted := slices.Clone(points)
	sort.SliceStable(sorted, func(i, j int) bool { return sorted[i].RecordedAt.Before(sorted[j].RecordedAt) })
	result := processed{points: sorted, kept: make([]bool, len(sorted))}

	rejected, last := 0, -1
	var moving time.Duration
	for i, p := range sorted {
		switch {
		case i > 0 && p.RecordedAt.Equal(sorted[i-1].RecordedAt), p.AccuracyMeters > maxAccuracy:
			rejected++
			continue
		case last < 0:
			result.kept[i], last = true, i
			continue
		}
		step := distance(sorted[last], p)
		elapsed := p.RecordedAt.Sub(sorted[last].RecordedAt)
		if step > maxSpeed*elapsed.Seconds() {
			rejected++
			continue
		}
		if step < minStep {
			continue
		}
		if elapsed <= maxMovingGap {
			moving += elapsed
		}
		result.kept[i], last = true, i
	}
	for _, kept := range result.kept {
		if kept {
			result.keptCount++
		}
	}
	result.movingSeconds = int(moving / time.Second)
	result.quality = quality(sorted, result.keptCount, rejected)
	return result
}

// quality grades how well the points describe the route: by the share of points
// dropped as errors and by the median reported accuracy.
func quality(points []Point, kept, rejected int) Quality {
	if kept < 2 {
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
