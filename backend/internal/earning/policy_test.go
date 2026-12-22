package earning

import (
	"math"
	"testing"

	"github.com/stretchr/testify/assert"
)

// policyV1 matches the v1 row seeded by V8__create_point_awards.sql.
var policyV1 = Policy{Version: 1, StepsPerPoint: 100, DailyCap: 100}

func TestPolicyPoints(t *testing.T) {
	tests := []struct {
		name   string
		steps  int32
		points int32
	}{
		{"no steps", 0, 0},
		{"negative total", -5, 0},
		{"below the first point", 99, 0},
		{"first point", 100, 1},
		{"rounds down", 1_999, 19},
		{"1,000 steps earn 10 points", 1_000, 10},
		{"just below the cap", 9_999, 99},
		{"reaches the cap", 10_000, 100},
		{"above the cap", 10_099, 100},
		{"far above the cap", 50_000, 100},
		{"largest total", math.MaxInt32, 100},
	}
	for _, test := range tests {
		t.Run(test.name, func(t *testing.T) {
			assert.Equal(t, test.points, policyV1.Points(test.steps))
		})
	}
}
