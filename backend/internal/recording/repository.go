package recording

import (
	"context"
	"errors"
	"time"

	"github.com/Andyvo1009/w2e/backend/internal/auth/service"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

type PostgresRepo struct {
	db *pgxpool.Pool
}

func NewPostgresRepo(db *pgxpool.Pool) *PostgresRepo {
	return &PostgresRepo{db: db}
}

const summaryColumns = `
	r.id::text, r.kind, r.started_at, r.ended_at, r.active_seconds, r.moving_seconds, r.distance_meters, r.quality,
	r.points_received, r.points_kept, r.points_rejected, r.ride_meters, r.ride_seconds, r.route_expires_at, r.route_deleted_at IS NOT NULL
`

func scanSummary(row pgx.CollectableRow) (Summary, error) {
	var s Summary
	err := row.Scan(&s.ID, &s.Kind, &s.StartedAt, &s.EndedAt, &s.ActiveSeconds, &s.MovingSeconds, &s.DistanceMeters, &s.Quality,
		&s.PointsReceived, &s.PointsKept, &s.PointsRejected, &s.RideMeters, &s.RideSeconds, &s.RouteExpiresAt, &s.RouteDeleted)
	return s, err
}

// save stores the recording, its route of one line per part and every point, in
// one transaction. If the ID is already stored for the user it changes nothing and
// returns the stored summary; for another user it returns ErrIDConflict. Without the
// user's consent it returns ErrConsentRequired.
func (r *PostgresRepo) save(ctx context.Context, userID string, upload Upload, p processed, expiresAt time.Time) (Summary, error) {
	n := len(p.points)
	times := make([]time.Time, n)
	lngs, lats, accuracies := make([]float64, n), make([]float64, n), make([]float64, n)
	altitudes, speeds, segments := make([]*float64, n), make([]*float64, n), make([]int32, n)
	for i, point := range p.points {
		times[i], lngs[i], lats[i], accuracies[i] = point.RecordedAt, point.Longitude, point.Latitude, point.AccuracyMeters
		altitudes[i], speeds[i], segments[i] = point.AltitudeMeters, point.SpeedMPS, int32(point.Segment)
	}
	var routeLngs, routeLats []float64
	var routeSegments []int32
	for _, line := range p.route {
		for _, point := range line {
			routeLngs, routeLats = append(routeLngs, point.Longitude), append(routeLats, point.Latitude)
			routeSegments = append(routeSegments, int32(point.Segment))
		}
	}
	activeSeconds := p.activeSeconds
	if upload.ActiveSeconds != nil {
		activeSeconds = *upload.ActiveSeconds
	}

	var summary Summary
	err := pgx.BeginFunc(ctx, r.db, func(tx pgx.Tx) error {
		// The lock makes a withdrawal wait for this upload, so nothing is stored after it.
		var consented bool
		err := tx.QueryRow(ctx, `
			SELECT TRUE FROM recording_consents
			WHERE user_id = $1 AND status = 'granted' AND policy_version = $2
			FOR SHARE
		`, userID, consentVersion).Scan(&consented)
		if errors.Is(err, pgx.ErrNoRows) {
			return ErrConsentRequired
		}
		if err != nil {
			return err
		}
		// One line per part with a move, never joined across a pause or a ride. The distance
		// is in whole meters, rounded down, so kilometers with two decimals round the
		// same as in the app, which has the exact distance.
		rows, err := tx.Query(ctx, `
			WITH kept AS (
				SELECT p.lng, p.lat, p.segment, p.n
				FROM unnest($9::float8[], $10::float8[], $13::integer[]) WITH ORDINALITY AS p(lng, lat, segment, n)
			), lines AS (
				SELECT segment, ST_MakeLine(ST_MakePoint(lng, lat) ORDER BY n) AS line
				FROM kept GROUP BY segment
			), route AS (
				SELECT ST_SetSRID(ST_Multi(ST_Collect(line ORDER BY segment)), 4326)::geography AS route FROM lines
			)
			INSERT INTO recordings AS r (id, user_id, kind, started_at, ended_at, active_seconds, moving_seconds,
				distance_meters, quality, points_received, points_kept, points_rejected, ride_meters, ride_seconds, route, route_expires_at)
			SELECT $1, $2, $3, $4, $5, $14, $6, $16::integer,
				$7, $8, $11, $15, $17, $18, route.route, $12
			FROM route
			ON CONFLICT (id) DO NOTHING
			RETURNING `+summaryColumns,
			upload.ID, userID, string(kindOf(p.meters, activeSeconds)), upload.StartedAt, upload.EndedAt, p.movingSeconds,
			string(p.quality), n, routeLngs, routeLats, p.keptCount, expiresAt, routeSegments, activeSeconds, p.rejected, int32(p.meters),
			int32(p.ridden.meters), int32(p.ridden.duration/time.Second))
		if err != nil {
			return err
		}
		summary, err = pgx.CollectExactlyOneRow(rows, scanSummary)
		if errors.Is(err, pgx.ErrNoRows) {
			// A retry, or an ID another account already used.
			summary, err = r.summary(ctx, tx, userID, upload.ID)
			if errors.Is(err, ErrNotFound) {
				return ErrIDConflict
			}
			return err
		}
		if err != nil || n == 0 {
			return err
		}
		_, err = tx.Exec(ctx, `
			INSERT INTO recording_points (recording_id, seq, segment, recorded_at, location, accuracy_meters, altitude_meters, speed_mps, kept)
			SELECT $1, p.n - 1, p.segment, p.recorded_at, ST_SetSRID(ST_MakePoint(p.lng, p.lat), 4326)::geography,
				p.accuracy, p.altitude, p.speed, p.kept
			FROM unnest($2::timestamptz[], $3::float8[], $4::float8[], $5::float8[], $6::float8[], $7::float8[], $8::boolean[], $9::integer[])
				WITH ORDINALITY AS p(recorded_at, lng, lat, accuracy, altitude, speed, kept, segment, n)
		`, upload.ID, times, lngs, lats, accuracies, altitudes, speeds, p.kept, segments)
		return err
	})
	return summary, err
}

func scanConsent(row pgx.Row) (Consent, error) {
	var consent Consent
	err := row.Scan(&consent.Status, &consent.PolicyVersion, &consent.UpdatedAt)
	if errors.Is(err, pgx.ErrNoRows) {
		return Consent{}, service.ErrInvalidSession
	}
	return consent, err
}

func (r *PostgresRepo) consent(ctx context.Context, userID string) (Consent, error) {
	return scanConsent(r.db.QueryRow(ctx, `
		SELECT COALESCE(c.status, 'not_set'), c.policy_version, c.updated_at
		FROM users u LEFT JOIN recording_consents c ON c.user_id = u.id
		WHERE u.id = $1
	`, userID))
}

// updateConsent follows the health consent: repeating a choice keeps its time.
func (r *PostgresRepo) updateConsent(ctx context.Context, userID string, granted bool, version int) (Consent, error) {
	return scanConsent(r.db.QueryRow(ctx, `
		INSERT INTO recording_consents AS current (user_id, status, policy_version)
		SELECT id, CASE WHEN $2 THEN 'granted' ELSE 'denied' END, CASE WHEN $2 THEN $3::integer END
		FROM users WHERE id = $1 FOR KEY SHARE
		ON CONFLICT (user_id) DO UPDATE SET
			status = CASE
				WHEN $2 THEN 'granted'
				WHEN current.status = 'granted' THEN 'revoked'
				ELSE current.status
			END,
			policy_version = CASE WHEN $2 THEN EXCLUDED.policy_version ELSE current.policy_version END,
			updated_at = CASE
				WHEN ($2 AND (current.status <> 'granted' OR current.policy_version <> EXCLUDED.policy_version))
					OR (NOT $2 AND current.status = 'granted') THEN clock_timestamp()
				ELSE current.updated_at
			END
		RETURNING status, policy_version, updated_at
	`, userID, granted, version))
}

type querier interface {
	Query(ctx context.Context, sql string, args ...any) (pgx.Rows, error)
}

func (r *PostgresRepo) summary(ctx context.Context, q querier, userID, id string) (Summary, error) {
	rows, err := q.Query(ctx, "SELECT "+summaryColumns+" FROM recordings r WHERE r.id = $1 AND r.user_id = $2", id, userID)
	if err != nil {
		return Summary{}, err
	}
	summary, err := pgx.CollectExactlyOneRow(rows, scanSummary)
	if errors.Is(err, pgx.ErrNoRows) {
		return Summary{}, ErrNotFound
	}
	return summary, err
}

// recording returns the user's recording with its route as GeoJSON.
func (r *PostgresRepo) recording(ctx context.Context, userID, id string) (Recording, error) {
	rows, err := r.db.Query(ctx, "SELECT "+summaryColumns+`, ST_AsGeoJSON(r.route, 6)
		FROM recordings r WHERE r.id = $1 AND r.user_id = $2`, id, userID)
	if err != nil {
		return Recording{}, err
	}
	recording, err := pgx.CollectExactlyOneRow(rows, func(row pgx.CollectableRow) (Recording, error) {
		var rec Recording
		var route *string
		err := row.Scan(&rec.ID, &rec.Kind, &rec.StartedAt, &rec.EndedAt, &rec.ActiveSeconds, &rec.MovingSeconds, &rec.DistanceMeters, &rec.Quality,
			&rec.PointsReceived, &rec.PointsKept, &rec.PointsRejected, &rec.RideMeters, &rec.RideSeconds, &rec.RouteExpiresAt, &rec.RouteDeleted, &route)
		if route != nil {
			rec.Route = []byte(*route)
		}
		return rec, err
	})
	if errors.Is(err, pgx.ErrNoRows) {
		return Recording{}, ErrNotFound
	}
	return recording, err
}

func (r *PostgresRepo) summaries(ctx context.Context, userID string, before *Position, limit int) ([]Summary, error) {
	var startedAt *time.Time
	var id *string
	if before != nil {
		startedAt, id = &before.StartedAt, &before.ID
	}
	rows, err := r.db.Query(ctx, "SELECT "+summaryColumns+` FROM recordings r
		WHERE r.user_id = $1 AND ($2::timestamptz IS NULL OR (r.started_at, r.id) < ($2, $3::uuid))
		ORDER BY r.started_at DESC, r.id DESC
		LIMIT $4
	`, userID, startedAt, id, limit)
	if err != nil {
		return nil, err
	}
	return pgx.CollectRows(rows, scanSummary)
}

// recent returns up to limit recordings uploaded since, with their owners.
func (r *PostgresRepo) recent(ctx context.Context, since time.Time, limit int) ([]userRecording, error) {
	rows, err := r.db.Query(ctx, "SELECT "+summaryColumns+`, r.user_id::text FROM recordings r
		WHERE r.created_at >= $1 ORDER BY r.created_at LIMIT $2`, since, limit)
	if err != nil {
		return nil, err
	}
	return pgx.CollectRows(rows, func(row pgx.CollectableRow) (userRecording, error) {
		var u userRecording
		s := &u.Summary
		err := row.Scan(&s.ID, &s.Kind, &s.StartedAt, &s.EndedAt, &s.ActiveSeconds, &s.MovingSeconds, &s.DistanceMeters, &s.Quality,
			&s.PointsReceived, &s.PointsKept, &s.PointsRejected, &s.RideMeters, &s.RideSeconds, &s.RouteExpiresAt, &s.RouteDeleted, &u.UserID)
		return u, err
	})
}

// dayDistances sums the distance each user recorded on each day in Vietnam, for
// recordings started from from until to.
func (r *PostgresRepo) dayDistances(ctx context.Context, from, to time.Time, limit int) ([]dayDistance, error) {
	rows, err := r.db.Query(ctx, `
		SELECT user_id::text, (started_at AT TIME ZONE 'Asia/Ho_Chi_Minh')::date AS day, SUM(distance_meters)
		FROM recordings
		WHERE started_at >= $1 AND started_at < $2
		GROUP BY 1, 2
		LIMIT $3
	`, from, to, limit)
	if err != nil {
		return nil, err
	}
	return pgx.CollectRows(rows, func(row pgx.CollectableRow) (dayDistance, error) {
		var d dayDistance
		err := row.Scan(&d.UserID, &d.Day, &d.DistanceMeters)
		d.Day = time.Date(d.Day.Year(), d.Day.Month(), d.Day.Day(), 0, 0, 0, 0, time.UTC)
		return d, err
	})
}

func (r *PostgresRepo) remove(ctx context.Context, userID, id string) error {
	tag, err := r.db.Exec(ctx, "DELETE FROM recordings WHERE id = $1 AND user_id = $2", id, userID)
	if err == nil && tag.RowsAffected() == 0 {
		return ErrNotFound
	}
	return err
}

// purge deletes the route and points of up to limit recordings whose retention
// ended by now, and returns how many it cleared.
func (r *PostgresRepo) purge(ctx context.Context, now time.Time, limit int) (int, error) {
	var cleared int
	err := pgx.BeginFunc(ctx, r.db, func(tx pgx.Tx) error {
		rows, err := tx.Query(ctx, `
			SELECT id FROM recordings
			WHERE route_deleted_at IS NULL AND route_expires_at <= $1
			ORDER BY route_expires_at
			LIMIT $2
			FOR UPDATE SKIP LOCKED
		`, now, limit)
		if err != nil {
			return err
		}
		ids, err := pgx.CollectRows(rows, pgx.RowTo[string])
		if err != nil || len(ids) == 0 {
			return err
		}
		if _, err := tx.Exec(ctx, "DELETE FROM recording_points WHERE recording_id = ANY($1::uuid[])", ids); err != nil {
			return err
		}
		tag, err := tx.Exec(ctx, "UPDATE recordings SET route = NULL, route_deleted_at = $2 WHERE id = ANY($1::uuid[])", ids, now)
		cleared = int(tag.RowsAffected())
		return err
	})
	return cleared, err
}
