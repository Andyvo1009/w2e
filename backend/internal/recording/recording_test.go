package recording

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"testing"
	"time"
	"uuid"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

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
	version := consentVersion
	_, err := NewService(NewPostgresRepo(pool), nil).UpdateConsent(t.Context(), id, true, &version)
	require.NoError(t, err)
	return id
}

func countPoints(t *testing.T, pool *pgxpool.Pool, recordingID string) (all, kept int) {
	t.Helper()
	require.NoError(t, pool.QueryRow(t.Context(),
		"SELECT COUNT(*), COUNT(*) FILTER (WHERE kept) FROM recording_points WHERE recording_id = $1", recordingID).Scan(&all, &kept))
	return all, kept
}

func upload(points []Point, started time.Time) Upload {
	return Upload{ID: uuid.New().String(), StartedAt: started, EndedAt: started.Add(time.Hour), Points: points}
}

// shift moves the test walk to start at started.
func shift(points []Point, started time.Time) []Point {
	for i := range points {
		points[i].RecordedAt = started.Add(points[i].RecordedAt.Sub(start))
	}
	return points
}

func TestSaveAndRead(t *testing.T) {
	ctx := t.Context()
	pool := testPool(t)
	service := NewService(NewPostgresRepo(pool), nil)
	walker, other := createUser(t, pool), createUser(t, pool)
	started := time.Now().Add(-2 * time.Hour).UTC().Truncate(time.Second)

	points := shift(walk(20), started)
	points[9].Longitude += 0.01 // a GPS jump
	altitude := 12.5
	points[0].AltitudeMeters = &altitude
	walkUpload := upload(points, started)
	saved, err := service.Save(ctx, walker, walkUpload)
	require.NoError(t, err)
	assert.Equal(t, walkUpload.ID, saved.ID)
	assert.EqualValues(t, 20, saved.PointsReceived)
	assert.EqualValues(t, 19, saved.PointsKept)
	// 19 steps of 0.0001° latitude, about 11 m each.
	assert.InDelta(t, 210, float64(saved.DistanceMeters), 2, "the jump should not count")
	assert.Equal(t, QualityGood, saved.Quality)
	assert.Equal(t, KindRun, saved.Kind, "11 m every 5 seconds")
	assert.True(t, saved.RouteExpiresAt.Equal(walkUpload.EndedAt.Add(RouteRetention)))
	all, kept := countPoints(t, pool, saved.ID)
	assert.Equal(t, 20, all, "every point should be stored, including dropped ones")
	assert.Equal(t, 19, kept)

	again, err := service.Save(ctx, walker, Upload{ID: walkUpload.ID, StartedAt: started, EndedAt: started.Add(time.Minute)})
	require.NoError(t, err)
	assert.Equal(t, saved, again, "a retry should return the stored recording unchanged")
	_, err = service.Save(ctx, other, walkUpload)
	assert.ErrorIs(t, err, ErrIDConflict)

	recording, err := service.Recording(ctx, walker, saved.ID)
	require.NoError(t, err)
	var route struct {
		Type        string         `json:"type"`
		Coordinates [][][2]float64 `json:"coordinates"`
	}
	require.NoError(t, json.Unmarshal(recording.Route, &route))
	assert.Equal(t, "MultiLineString", route.Type)
	require.Len(t, route.Coordinates, 1)
	require.Len(t, route.Coordinates[0], 19)
	assert.InDelta(t, 106.7009, route.Coordinates[0][0][0], 1e-5, "GeoJSON lists longitude first")
	assert.InDelta(t, 10.7769, route.Coordinates[0][0][1], 1e-5)
	_, err = service.Recording(ctx, other, saved.ID)
	assert.ErrorIs(t, err, ErrNotFound, "another account should not see the route")

	single, err := service.Save(ctx, walker, upload(shift(walk(1), started.Add(time.Hour)), started.Add(time.Hour)))
	require.NoError(t, err)
	assert.Equal(t, QualityNone, single.Quality)
	assert.Zero(t, single.DistanceMeters)
	recording, err = service.Recording(ctx, walker, single.ID)
	require.NoError(t, err)
	assert.Nil(t, recording.Route)

	// The route index answers spatial queries, such as recordings near a place.
	var near int
	require.NoError(t, pool.QueryRow(ctx, `
		SELECT COUNT(*) FROM recordings
		WHERE user_id = $1 AND ST_DWithin(route, ST_SetSRID(ST_MakePoint(106.7009, 10.7770), 4326)::geography, 50)
	`, walker).Scan(&near))
	assert.Equal(t, 1, near)

	page, next, err := service.Recordings(ctx, walker, nil, 1)
	require.NoError(t, err)
	require.Len(t, page, 1)
	assert.Equal(t, single.ID, page[0].ID, "newest first")
	require.NotNil(t, next)
	page, next, err = service.Recordings(ctx, walker, next, 1)
	require.NoError(t, err)
	require.Len(t, page, 1)
	assert.Equal(t, saved.ID, page[0].ID)
	assert.Nil(t, next)

	assert.ErrorIs(t, service.Delete(ctx, other, saved.ID), ErrNotFound)
	require.NoError(t, service.Delete(ctx, walker, saved.ID))
	all, _ = countPoints(t, pool, saved.ID)
	assert.Zero(t, all, "deleting a recording should delete its points")
	assert.ErrorIs(t, service.Delete(ctx, walker, saved.ID), ErrNotFound)
}

func TestUploadNeedsConsent(t *testing.T) {
	ctx := t.Context()
	pool := testPool(t)
	service := NewService(NewPostgresRepo(pool), nil)
	walker := createUser(t, pool)
	started := time.Now().Add(-2 * time.Hour).UTC().Truncate(time.Second)
	version, unknown := consentVersion, consentVersion+1

	granted, err := service.Consent(ctx, walker)
	require.NoError(t, err)
	assert.Equal(t, "granted", granted.Status)
	again, err := service.UpdateConsent(ctx, walker, true, &version)
	require.NoError(t, err)
	assert.True(t, granted.UpdatedAt.Equal(*again.UpdatedAt), "repeating a choice keeps its time")

	seconds := 95
	first := upload(shift(walk(10), started), started)
	first.ActiveSeconds = &seconds
	saved, err := service.Save(ctx, walker, first)
	require.NoError(t, err)
	assert.EqualValues(t, 95, saved.ActiveSeconds, "the app's timer is kept")

	revoked, err := service.UpdateConsent(ctx, walker, false, nil)
	require.NoError(t, err)
	assert.Equal(t, "revoked", revoked.Status)
	_, err = service.Save(ctx, walker, upload(shift(walk(10), started), started))
	require.ErrorIs(t, err, ErrConsentRequired)
	_, err = service.Recording(ctx, walker, saved.ID)
	require.NoError(t, err, "withdrawing keeps saved recordings")
	require.NoError(t, service.Delete(ctx, walker, saved.ID), "and they can still be deleted")

	_, err = pool.Exec(ctx, "UPDATE recording_consents SET status = 'granted', policy_version = $2 WHERE user_id = $1", walker, unknown)
	require.NoError(t, err)
	_, err = service.Save(ctx, walker, upload(shift(walk(10), started), started))
	assert.ErrorIs(t, err, ErrConsentRequired, "a grant of another version does not count")

	_, err = pool.Exec(ctx, "DELETE FROM recording_consents WHERE user_id = $1", walker)
	require.NoError(t, err)
	unset, err := service.Consent(ctx, walker)
	require.NoError(t, err)
	assert.Equal(t, Consent{Status: "not_set"}, unset)
	_, err = service.Save(ctx, walker, upload(shift(walk(10), started), started))
	require.ErrorIs(t, err, ErrConsentRequired)
	denied, err := service.UpdateConsent(ctx, walker, false, nil)
	require.NoError(t, err)
	assert.Equal(t, "denied", denied.Status)
	_, err = service.UpdateConsent(ctx, walker, true, &unknown)
	assert.ErrorIs(t, err, ErrInvalidConsentVersion)
	_, err = service.UpdateConsent(ctx, walker, true, nil)
	assert.ErrorIs(t, err, ErrInvalidConsentVersion)
}

func TestPurgeDeletesRoutesAfterRetention(t *testing.T) {
	ctx := t.Context()
	pool := testPool(t)
	service := NewService(NewPostgresRepo(pool), nil)
	walker := createUser(t, pool)
	started := time.Now().Add(-2 * time.Hour).UTC().Truncate(time.Second)

	routed, err := service.Save(ctx, walker, upload(shift(walk(10), started), started))
	require.NoError(t, err)
	single, err := service.Save(ctx, walker, upload(shift(walk(1), started), started))
	require.NoError(t, err)

	cleared, err := service.Purge(ctx)
	require.NoError(t, err)
	recording, err := service.Recording(ctx, walker, routed.ID)
	require.NoError(t, err)
	assert.NotNil(t, recording.Route, "a route inside its retention should stay")

	service.now = func() time.Time { return routed.RouteExpiresAt.Add(time.Second) }
	cleared, err = service.Purge(ctx)
	require.NoError(t, err)
	assert.GreaterOrEqual(t, cleared, 2)
	for _, id := range []string{routed.ID, single.ID} {
		recording, err := service.Recording(ctx, walker, id)
		require.NoError(t, err)
		assert.Nil(t, recording.Route)
		assert.True(t, recording.RouteDeleted)
		all, _ := countPoints(t, pool, id)
		assert.Zero(t, all, "every point should be deleted, even without a route")
	}
	recording, err = service.Recording(ctx, walker, routed.ID)
	require.NoError(t, err)
	assert.Equal(t, routed.DistanceMeters, recording.DistanceMeters, "the summary should stay")

	_, err = pool.Exec(ctx, "DELETE FROM users WHERE id = $1", walker)
	require.NoError(t, err)
	var left int
	require.NoError(t, pool.QueryRow(ctx, "SELECT COUNT(*) FROM recordings WHERE user_id = $1", walker).Scan(&left))
	assert.Zero(t, left, "deleting the account should delete its recordings")
}

func TestHandlerRejectsInvalidRequests(t *testing.T) {
	router := chi.NewRouter()
	NewHandler(NewService(nil, nil)).Register(router)
	const id = "00000000-0000-4000-8000-000000000011"
	head := `{"id":"` + id + `","kind":"walk","started_at":"2026-12-24T00:00:00Z","ended_at":"2026-12-24T01:00:00Z"`
	for name, body := range map[string]string{
		"empty":             ``,
		"no times":          `{"id":"` + id + `","kind":"walk","points":[]}`,
		"unknown field":     head + `,"user_id":"` + id + `"}`,
		"point no lat":      head + `,"points":[{"recorded_at":"2026-12-24T00:00:05Z","longitude":106.7,"accuracy_meters":5}]}`,
		"point no time":     head + `,"points":[{"latitude":10.7,"longitude":106.7,"accuracy_meters":5}]}`,
		"point no accuracy": head + `,"points":[{"recorded_at":"2026-12-24T00:00:05Z","latitude":10.7,"longitude":106.7}]}`,
		"too large":         head + `,"points":[` + strings.Repeat(`{"recorded_at":"2026-12-24T00:00:05Z","latitude":10.7,"longitude":106.7,"accuracy_meters":5},`, 30_000) + `{}]}`,
	} {
		t.Run(name, func(t *testing.T) {
			res := httptest.NewRecorder()
			router.ServeHTTP(res, httptest.NewRequest(http.MethodPost, "/recordings", strings.NewReader(body)))
			assert.Equal(t, http.StatusBadRequest, res.Code)
			assert.JSONEq(t, `{"code":"invalid_request"}`, res.Body.String())
		})
	}
	for _, path := range []string{"/recordings?limit=0", "/recordings?limit=51", "/recordings?cursor=1_x", "/recordings?cursor=" + id} {
		res := httptest.NewRecorder()
		router.ServeHTTP(res, httptest.NewRequest(http.MethodGet, path, nil))
		assert.Equal(t, http.StatusBadRequest, res.Code, path)
	}
	for _, method := range []string{http.MethodGet, http.MethodDelete} {
		res := httptest.NewRecorder()
		router.ServeHTTP(res, httptest.NewRequest(method, "/recordings/not-an-id", nil))
		assert.Equal(t, http.StatusNotFound, res.Code)
		assert.JSONEq(t, `{"code":"recording_not_found"}`, res.Body.String())
	}
}

func TestPauseIsNotPartOfTheRoute(t *testing.T) {
	ctx := t.Context()
	pool := testPool(t)
	service := NewService(NewPostgresRepo(pool), nil)
	walker := createUser(t, pool)
	started := time.Now().Add(-2 * time.Hour).UTC().Truncate(time.Second)

	// 10 steps north, a 10-minute pause while moving about 2 km east, 10 more steps.
	points := shift(walk(22), started)
	for i := 11; i < 22; i++ {
		points[i].Segment = 2
		points[i].RecordedAt = points[i].RecordedAt.Add(10 * time.Minute)
		points[i].Longitude += 0.02
	}
	saved, err := service.Save(ctx, walker, upload(points, started))
	require.NoError(t, err)
	assert.InDelta(t, 220, float64(saved.DistanceMeters), 3, "only the 20 steps count, not the 2 km pause")
	assert.EqualValues(t, 100, saved.ActiveSeconds)
	assert.EqualValues(t, 22, saved.PointsKept)

	recording, err := service.Recording(ctx, walker, saved.ID)
	require.NoError(t, err)
	var route struct {
		Type        string         `json:"type"`
		Coordinates [][][2]float64 `json:"coordinates"`
	}
	require.NoError(t, json.Unmarshal(recording.Route, &route))
	assert.Equal(t, "MultiLineString", route.Type)
	require.Len(t, route.Coordinates, 2, "one line per segment")
	assert.Len(t, route.Coordinates[0], 11)
	assert.Len(t, route.Coordinates[1], 11)

	var segments []int32
	rows, err := pool.Query(ctx, "SELECT segment FROM recording_points WHERE recording_id = $1 ORDER BY seq", saved.ID)
	require.NoError(t, err)
	for rows.Next() {
		var segment int32
		require.NoError(t, rows.Scan(&segment))
		segments = append(segments, segment)
	}
	require.NoError(t, rows.Err())
	require.Len(t, segments, 22)
	assert.EqualValues(t, 1, segments[10])
	assert.EqualValues(t, 2, segments[11])
}

func TestWrongFirstFixDoesNotAddDistance(t *testing.T) {
	ctx := t.Context()
	pool := testPool(t)
	service := NewService(NewPostgresRepo(pool), nil)
	walker := createUser(t, pool)
	started := time.Now().Add(-2 * time.Hour).UTC().Truncate(time.Second)

	points := shift(walk(40), started)
	points[0].Longitude += 0.02
	points[0].AccuracyMeters = 40
	saved, err := service.Save(ctx, walker, upload(points, started))
	require.NoError(t, err)
	assert.InDelta(t, 38*11.06, float64(saved.DistanceMeters), 3, "the 2 km first fix should not count")
	assert.EqualValues(t, 39, saved.PointsKept)
	assert.Equal(t, QualityGood, saved.Quality)
}
