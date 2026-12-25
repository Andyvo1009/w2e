package admin

import (
	"net/http"
	"testing"

	"github.com/stretchr/testify/assert"
)

func TestReport(t *testing.T) {
	s := newSite(t)
	s.signInOperator()
	s.createWalker("report")
	all := read[reportResponse](s, api+"/analytics")
	assert.Positive(t, all.Redeemers)
	assert.GreaterOrEqual(t, all.Signups, all.Redeemers)
	assert.GreaterOrEqual(t, all.D1.Eligible, all.D1.Retained)

	assert.Zero(t, read[reportResponse](s, api+"/analytics?from=2020-01-01&to=2020-01-01").Signups)
	for _, query := range []string{"from=yesterday", "to=2020-13-01", "from=2020-02-02&to=2020-02-01"} {
		assert.JSONEq(t, `{"code":"invalid_request"}`, s.get(api+"/analytics?"+query, http.StatusBadRequest), query)
	}
}
