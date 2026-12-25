package recording

import (
	"encoding/json"
	"os"
	"testing"
	"time"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

// The expected routes come from the app's own rules, apps/src/features/recording/distance.ts,
// through testdata/generate.mjs.
func TestProcessMatchesTheApp(t *testing.T) {
	data, err := os.ReadFile("testdata/tracks.json")
	require.NoError(t, err)
	var cases []struct {
		Name   string
		Meters float64
		Lines  [][][2]float64
		Points [][6]*float64
	}
	require.NoError(t, json.Unmarshal(data, &cases))
	require.NotEmpty(t, cases)
	for _, c := range cases {
		t.Run(c.Name, func(t *testing.T) {
			points := make([]Point, len(c.Points))
			for i, p := range c.Points {
				points[i] = Point{Segment: int(*p[0]), RecordedAt: time.UnixMilli(int64(*p[1])),
					Latitude: *p[2], Longitude: *p[3], AccuracyMeters: *p[4], SpeedMPS: p[5]}
			}
			got := process(points)
			assert.InDelta(t, c.Meters, got.meters, 1e-5)
			require.Len(t, got.route, len(c.Lines))
			for i, line := range c.Lines {
				require.Len(t, got.route[i], len(line))
				for j, place := range line {
					assert.InDelta(t, place[0], got.route[i][j].Latitude, 1e-9)
					assert.InDelta(t, place[1], got.route[i][j].Longitude, 1e-9)
				}
			}
		})
	}
}
