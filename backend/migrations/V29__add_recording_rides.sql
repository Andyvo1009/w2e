-- Stretches of a recording faster than anyone can run, as on a motorbike. The distance
-- leaves them out. They raise the gps_speed flag for review and never change points.
ALTER TABLE recordings
    ADD COLUMN ride_meters  INTEGER NOT NULL DEFAULT 0 CHECK (ride_meters >= 0),
    ADD COLUMN ride_seconds INTEGER NOT NULL DEFAULT 0 CHECK (ride_seconds >= 0);
