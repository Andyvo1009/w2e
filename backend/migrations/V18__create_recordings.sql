-- Recorded walks and runs (P1). Users start and stop each recording themselves.
CREATE EXTENSION IF NOT EXISTS postgis;

CREATE TABLE recordings (
    id              UUID PRIMARY KEY, -- created by the app, so a retried upload stays one recording
    user_id         UUID NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    kind            TEXT NOT NULL CHECK (kind IN ('walk', 'run')),
    started_at      TIMESTAMPTZ NOT NULL,
    ended_at        TIMESTAMPTZ NOT NULL CHECK (ended_at > started_at),
    -- Time between the first and last point of each segment, so pauses between
    -- segments are left out, as the app's timer does.
    active_seconds  INTEGER NOT NULL CHECK (active_seconds >= 0),
    moving_seconds  INTEGER NOT NULL CHECK (moving_seconds >= 0),
    distance_meters INTEGER NOT NULL CHECK (distance_meters >= 0),
    quality         TEXT NOT NULL CHECK (quality IN ('good', 'fair', 'poor', 'none')),
    points_received INTEGER NOT NULL CHECK (points_received >= 0),
    points_kept     INTEGER NOT NULL CHECK (points_kept >= 0 AND points_kept <= points_received),
    -- One line per segment with at least two kept points; NULL when there is none.
    -- Segments are never joined, so a pause adds no distance. After
    -- route_expires_at the route and every point are deleted, route_deleted_at is
    -- set, and only the summary above remains.
    route            GEOGRAPHY(MULTILINESTRING, 4326),
    route_expires_at TIMESTAMPTZ NOT NULL,
    route_deleted_at TIMESTAMPTZ,
    created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX recordings_user_id_idx ON recordings (user_id, started_at DESC, id DESC);
CREATE INDEX recordings_route_idx ON recordings USING GIST (route);
CREATE INDEX recordings_route_expires_at_idx ON recordings (route_expires_at) WHERE route_deleted_at IS NULL;

-- Every point the app sent, with whether processing kept it, for pace and review.
CREATE TABLE recording_points (
    recording_id    UUID NOT NULL REFERENCES recordings (id) ON DELETE CASCADE,
    seq             INTEGER NOT NULL CHECK (seq >= 0), -- order by segment, then time
    -- The app starts a new segment after a pause or an interruption.
    segment         INTEGER NOT NULL CHECK (segment >= 1),
    recorded_at     TIMESTAMPTZ NOT NULL,
    location        GEOGRAPHY(POINT, 4326) NOT NULL,
    accuracy_meters REAL NOT NULL CHECK (accuracy_meters > 0),
    altitude_meters REAL,
    speed_mps       REAL CHECK (speed_mps >= 0),
    kept            BOOLEAN NOT NULL,
    PRIMARY KEY (recording_id, seq)
);
