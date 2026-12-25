package activity

import (
	"context"
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"testing"
	"time"

	"github.com/Andyvo1009/w2e/backend/internal/earning"
	"github.com/Andyvo1009/w2e/backend/internal/wallet"
	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

const (
	phone  = "11111111-1111-4111-8111-111111111111"
	tablet = "22222222-2222-4222-8222-222222222222"
)

// 00:30 on 21 December in Vietnam is still 20 December in UTC.
var fixedNow = time.Date(2026, 12, 20, 17, 30, 0, 0, time.UTC)

func date(day int) time.Time {
	return time.Date(2026, 12, day, 0, 0, 0, 0, time.UTC)
}

// withManual marks part of the report's steps as typed in by hand.
func withManual(report Report, steps int32) Report {
	report.ManualSteps = &steps
	return report
}

// consentStub answers consent checks without the auth package.
type consentStub struct {
	allowed bool
	err     error
}

func (c consentStub) StepSharingAllowed(context.Context, string) (bool, error) {
	return c.allowed, c.err
}

// pointsStub awards 1 point per 100 steps without a database.
type pointsStub struct {
	err error
}

func (p pointsStub) AwardDays(_ context.Context, _ string, totals []earning.DayTotal) ([]earning.Award, error) {
	if p.err != nil {
		return nil, p.err
	}
	awards := make([]earning.Award, len(totals))
	for i, total := range totals {
		awards[i] = earning.Award{Day: total.Day, EligibleSteps: total.Steps, Points: total.Steps / 100, PolicyVersion: 1}
	}
	return awards, nil
}

func (p pointsStub) DayAward(context.Context, string, time.Time) (*earning.Award, error) {
	return nil, p.err
}

func (p pointsStub) Hold(context.Context, string) (wallet.Hold, error) {
	return wallet.Hold{}, p.err
}

func noRules(Report, *Report) []Rule { return nil }

func testService(t *testing.T, repo *PostgresRepo, consent ConsentChecker) *Service {
	t.Helper()
	return testServiceWithPoints(t, repo, consent, pointsStub{})
}

func testServiceWithPoints(t *testing.T, repo *PostgresRepo, consent ConsentChecker, points PointsAwarder) *Service {
	t.Helper()
	service, err := NewService(repo, consent, points)
	require.NoError(t, err)
	service.now = func() time.Time { return fixedNow }
	return service
}

func testPool(t *testing.T) *pgxpool.Pool {
	t.Helper()
	databaseURL := os.Getenv("AUTH_TEST_DATABASE_URL")
	if databaseURL == "" {
		t.Skip("set AUTH_TEST_DATABASE_URL to a migrated test database")
	}

	pool, err := pgxpool.New(t.Context(), databaseURL)
	require.NoError(t, err)
	t.Cleanup(pool.Close)
	return pool
}

func createUser(t *testing.T, pool *pgxpool.Pool) string {
	t.Helper()
	var id string
	require.NoError(t, pool.QueryRow(t.Context(), "INSERT INTO users (id) VALUES (gen_random_uuid()) RETURNING id::text").Scan(&id))
	t.Cleanup(func() {
		_, err := pool.Exec(context.Background(), "DELETE FROM users WHERE id = $1", id)
		assert.NoError(t, err)
	})
	return id
}

func testRouter(service *Service) http.Handler {
	router := chi.NewRouter()
	NewHandler(service).Register(router)
	return router
}

func sendRequest(router http.Handler, method, path, body string) *httptest.ResponseRecorder {
	req := httptest.NewRequest(method, path, strings.NewReader(body))
	if body != "" {
		req.Header.Set("Content-Type", "application/json")
	}
	res := httptest.NewRecorder()
	router.ServeHTTP(res, req)
	return res
}
