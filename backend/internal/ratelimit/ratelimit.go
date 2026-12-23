// Package ratelimit caps how often one signed-in user can call an endpoint.
package ratelimit

import (
	"math"
	"net/http"
	"strconv"
	"sync"
	"time"

	authhandler "github.com/Andyvo1009/w2e/backend/internal/auth/handler"
	"github.com/Andyvo1009/w2e/backend/internal/httpjson"
)

// PerUser allows each user limit requests per window and answers the rest with
// 429 retry_later. It must run after RequireAuth. Counts are kept in this process,
// so they reset on restart and apply to each server instance separately.
func PerUser(limit int, window time.Duration) func(http.Handler) http.Handler {
	l := &limiter{limit: limit, window: window, now: time.Now}
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			user, _ := authhandler.UserFromContext(r.Context())
			if wait := l.take(user.ID); wait > 0 {
				w.Header().Set("Retry-After", strconv.Itoa(int(math.Ceil(wait.Seconds()))))
				httpjson.WriteError(w, http.StatusTooManyRequests, "retry_later")
				return
			}
			next.ServeHTTP(w, r)
		})
	}
}

type limiter struct {
	limit  int
	window time.Duration
	now    func() time.Time

	mu     sync.Mutex
	resets time.Time
	counts map[string]int
}

// take counts a request and returns 0, or how long to wait once key is over the
// limit. All counts are dropped when the window ends, which bounds memory.
func (l *limiter) take(key string) time.Duration {
	l.mu.Lock()
	defer l.mu.Unlock()
	now := l.now()
	if !now.Before(l.resets) {
		l.resets, l.counts = now.Add(l.window), make(map[string]int)
	}
	if l.counts[key] >= l.limit {
		return l.resets.Sub(now)
	}
	l.counts[key]++
	return 0
}
