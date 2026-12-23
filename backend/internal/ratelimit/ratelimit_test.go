package ratelimit

import (
	"net/http"
	"net/http/httptest"
	"sync"
	"sync/atomic"
	"testing"
	"time"

	"github.com/stretchr/testify/assert"
)

func TestTake(t *testing.T) {
	now := time.Date(2026, 12, 24, 0, 0, 0, 0, time.UTC)
	l := &limiter{limit: 2, window: time.Minute, now: func() time.Time { return now }}

	assert.Zero(t, l.take("a"))
	assert.Zero(t, l.take("a"))
	now = now.Add(20 * time.Second)
	assert.Equal(t, 40*time.Second, l.take("a"))
	assert.Zero(t, l.take("b"), "users should have separate limits")
	now = now.Add(40 * time.Second)
	assert.Zero(t, l.take("a"), "a new window should allow requests again")
	assert.Len(t, l.counts, 1, "old counts should be dropped")
}

func TestPerUser(t *testing.T) {
	var served atomic.Int32
	handler := PerUser(5, time.Minute)(http.HandlerFunc(func(http.ResponseWriter, *http.Request) { served.Add(1) }))
	var wg sync.WaitGroup
	for range 50 {
		wg.Go(func() { handler.ServeHTTP(httptest.NewRecorder(), httptest.NewRequest(http.MethodPost, "/", nil)) })
	}
	wg.Wait()
	assert.EqualValues(t, 5, served.Load(), "concurrent requests should not pass the limit")

	res := httptest.NewRecorder()
	handler.ServeHTTP(res, httptest.NewRequest(http.MethodPost, "/", nil))
	assert.Equal(t, http.StatusTooManyRequests, res.Code)
	assert.JSONEq(t, `{"code":"retry_later"}`, res.Body.String())
	assert.Regexp(t, `^([1-9]|[1-5][0-9]|60)$`, res.Header().Get("Retry-After"))
}
