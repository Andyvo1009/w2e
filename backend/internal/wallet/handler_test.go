package wallet

import (
	"net/url"
	"testing"
	"time"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestParsePage(t *testing.T) {
	tests := []struct {
		query  string
		before int64
		limit  int
		ok     bool
	}{
		{"", 0, defaultPageSize, true},
		{"limit=1", 0, 1, true},
		{"limit=50&cursor=12", 12, 50, true},
		{"cursor=9223372036854775807", 9223372036854775807, defaultPageSize, true},
		{"limit=0", 0, 0, false},
		{"limit=51", 0, 0, false},
		{"limit=-1", 0, 0, false},
		{"limit=", 0, 0, false},
		{"limit=ten", 0, 0, false},
		{"cursor=", 0, 0, false},
		{"cursor=0", 0, 0, false},
		{"cursor=-3", 0, 0, false},
		{"cursor=abc", 0, 0, false},
		{"cursor=9223372036854775808", 0, 0, false},
	}
	for _, test := range tests {
		t.Run(test.query, func(t *testing.T) {
			query, err := url.ParseQuery(test.query)
			require.NoError(t, err)
			before, limit, ok := parsePage(query)
			assert.Equal(t, test.ok, ok)
			assert.Equal(t, test.before, before)
			assert.Equal(t, test.limit, limit)
		})
	}
}

func TestTransactionResponseHidesInternalReferences(t *testing.T) {
	vietnam := time.FixedZone("ICT", 7*60*60)
	award := toTransactionResponse(Transaction{
		ID: 7, Kind: KindCredit, Amount: 64, BalanceAfter: 64, Reason: ReasonDailyAward,
		Reference: "2026-12-22", CreatedAt: time.Date(2026, 12, 23, 0, 30, 0, 0, vietnam),
	})
	require.NotNil(t, award.Day)
	assert.Equal(t, "2026-12-22", *award.Day)
	assert.Equal(t, "7", award.ID)
	assert.Equal(t, "completed", award.Status)
	assert.Equal(t, time.UTC, award.CreatedAt.Location())

	for _, reason := range []Reason{ReasonAdjustment, ReasonRedemption} {
		response := toTransactionResponse(Transaction{ID: 8, Reason: reason, Reference: "case-42"})
		assert.Nil(t, response.Day, "%s should not expose its reference", reason)
	}
}
