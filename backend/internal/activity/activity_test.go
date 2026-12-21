package activity

import (
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

const (
	phone  = "11111111-1111-4111-8111-111111111111"
	tablet = "22222222-2222-4222-8222-222222222222"
)

// 00:30 on 21 December in Vietnam is still 20 December in UTC.
var fixedNow = time.Date(2026, 12, 20, 17, 30, 0, 0, time.UTC)

func date(day int) time.Time { return time.Date(2026, 12, day, 0, 0, 0, 0, time.UTC) }

func TestValidate(t *testing.T) {
	s, err := NewService(nil)
	if err != nil {
		t.Fatal(err)
	}
	s.now = func() time.Time { return fixedNow }
	ok := Report{Day: date(21), Steps: 10, ObservedAt: fixedNow}
	tests := []struct {
		name    string
		source  string
		reports []Report
		valid   bool
	}{
		{"today in Vietnam", "healthkit", []Report{ok}, true},
		{"zero steps", "healthkit", []Report{{date(21), 0, fixedNow}}, true},
		{"oldest allowed", "health_connect", []Report{{date(14), 1, fixedNow}}, true},
		{"too old", "healthkit", []Report{{date(13), 1, fixedNow}}, false},
		{"future day", "healthkit", []Report{{date(22), 1, fixedNow}}, false},
		{"negative", "healthkit", []Report{{date(21), -1, fixedNow}}, false},
		{"future reading", "healthkit", []Report{{date(21), 1, fixedNow.Add(time.Hour)}}, false},
		{"read before the day", "healthkit", []Report{{date(21), 1, fixedNow.Add(-time.Hour)}}, false},
		{"duplicate day", "healthkit", []Report{ok, ok}, false},
		{"empty", "healthkit", nil, false},
		{"unknown source", "manual", []Report{ok}, false},
	}
	for _, test := range tests {
		t.Run(test.name, func(t *testing.T) {
			if err := s.validate(test.source, test.reports); (err == nil) != test.valid {
				t.Fatalf("validate() = %v, want valid %v", err, test.valid)
			}
		})
	}
}

func TestSaveReports(t *testing.T) {
	url := os.Getenv("AUTH_TEST_DATABASE_URL")
	if url == "" {
		t.Skip("set AUTH_TEST_DATABASE_URL to a migrated test database")
	}
	pool, err := pgxpool.New(t.Context(), url)
	if err != nil {
		t.Fatal(err)
	}
	defer pool.Close()
	var userID, otherID string
	for _, id := range []*string{&userID, &otherID} {
		if err := pool.QueryRow(t.Context(), "INSERT INTO users (id) VALUES (gen_random_uuid()) RETURNING id::text").Scan(id); err != nil {
			t.Fatal(err)
		}
	}
	defer func() {
		_, _ = pool.Exec(t.Context(), "DELETE FROM users WHERE id = ANY($1::uuid[])", []string{userID, otherID})
	}()
	repo := NewPostgresRepo(pool)
	save := func(device string, steps int32, at time.Time, want int32) {
		t.Helper()
		got, err := repo.SaveReports(t.Context(), userID, "healthkit", device, []Report{{date(21), steps, at}})
		if err != nil || len(got) != 1 || got[0].Steps != want || !got[0].Day.Equal(date(21)) {
			t.Fatalf("got %+v, %v; want %d", got, err, want)
		}
	}
	save(phone, 3000, fixedNow, 3000)
	save(phone, 3000, fixedNow, 3000)
	save(phone, 6420, fixedNow.Add(time.Hour), 6420)
	save(phone, 3000, fixedNow, 6420)
	save(phone, 6000, fixedNow.Add(2*time.Hour), 6000)
	save(tablet, 6500, fixedNow, 6500)

	var wg sync.WaitGroup
	for i := range 20 {
		wg.Go(func() {
			if _, err := repo.SaveReports(t.Context(), userID, "healthkit", phone, []Report{
				{date(21), int32(7000 + i), fixedNow.Add(3*time.Hour + time.Duration(i)*time.Second)},
				{date(20), int32(i), fixedNow.Add(time.Duration(i) * time.Second)},
			}); err != nil {
				t.Error(err)
			}
		})
	}
	wg.Wait()
	if got, err := repo.DailySteps(t.Context(), userID, date(21)); err != nil || got == nil || got.Steps != 7019 {
		t.Fatalf("concurrent result %+v, %v", got, err)
	}
	if got, err := repo.DailySteps(t.Context(), otherID, date(21)); err != nil || got != nil {
		t.Fatalf("other user sees %+v, %v", got, err)
	}
	if got, err := repo.DailySteps(t.Context(), userID, date(19)); err != nil || got != nil {
		t.Fatalf("empty day %+v, %v", got, err)
	}
}

func TestHandlerRejectsBadRequests(t *testing.T) {
	s, _ := NewService(nil)
	s.now = func() time.Time { return fixedNow }
	router := chi.NewRouter()
	NewHandler(s).Register(router)
	for body, code := range map[string]string{
		`{}`: "invalid_request",
		`{"source":"healthkit","device_id":"x","days":[]}`:                                                                                      "invalid_request",
		`{"source":"healthkit","device_id":"` + phone + `","days":[]}`:                                                                          "invalid_step_report",
		`{"source":"healthkit","device_id":"` + phone + `","days":[{"date":"21/12/2026","steps":1,"observed_at":"2026-12-21T00:20:00+07:00"}]}`: "invalid_request",
		`{"source":"healthkit","device_id":"` + phone + `","days":[{"date":"2026-12-21","observed_at":"2026-12-21T00:20:00+07:00"}]}`:           "invalid_request",
		`{"user_id":"x","source":"healthkit","device_id":"` + phone + `","days":[]}`:                                                            "invalid_request",
	} {
		response := httptest.NewRecorder()
		router.ServeHTTP(response, httptest.NewRequest(http.MethodPost, "/health/sync", strings.NewReader(body)))
		if response.Code != 400 || !strings.Contains(response.Body.String(), code) {
			t.Errorf("%s -> %d %s, want %s", body, response.Code, response.Body, code)
		}
	}
}
