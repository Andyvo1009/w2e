-- GPS signals for fraud review (#29). A GPS flag never changes points; operators
-- review it with the step flags.

-- Points dropped as GPS errors: inaccurate fixes and impossible jumps. Points
-- left out only because they were standing still are not errors.
ALTER TABLE recordings
    ADD COLUMN points_rejected INTEGER NOT NULL DEFAULT 0 CHECK (points_rejected >= 0),
    ADD CONSTRAINT recordings_points_check CHECK (points_kept + points_rejected <= points_received);

-- The hourly review checks recordings uploaded in the last few days.
CREATE INDEX recordings_created_at_idx ON recordings (created_at);

ALTER TABLE step_flags
    DROP CONSTRAINT step_flags_rule_check,
    ADD CONSTRAINT step_flags_rule_check CHECK (rule IN (
        'impossible_volume', 'high_volume', 'high_rate', 'step_jump',
        'gps_speed',   -- a recording's average moving speed is too fast to be on foot
        'gps_errors',  -- too many of a recording's points were GPS errors
        'gps_distance' -- the day's recorded distance is too long for its steps
    )),
    -- The recording behind a gps_speed or gps_errors flag. The flag stays when the
    -- user deletes the recording.
    ADD COLUMN recording_id UUID REFERENCES recordings (id) ON DELETE SET NULL,
    -- What a GPS rule measured: meters a second, the share rejected, or meters a step.
    ADD COLUMN measured DOUBLE PRECISION;
