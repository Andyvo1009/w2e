-- Steps in the total that the source marked as typed in by hand. They never earn points.
-- NULL means the source did not say.
ALTER TABLE step_reports
    ADD COLUMN manual_steps INTEGER CHECK (manual_steps >= 0 AND manual_steps <= steps);

-- The account that a device's day counts for. The first account to sync the day keeps it,
-- so signing in to another account on the same device cannot earn from the same steps.
CREATE TABLE step_day_claims (
    device_id  UUID NOT NULL,
    day        DATE NOT NULL, -- calendar day in Asia/Ho_Chi_Minh
    user_id    UUID NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    claimed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (device_id, day)
);
CREATE INDEX step_day_claims_user_id_idx ON step_day_claims (user_id);

INSERT INTO step_day_claims (device_id, day, user_id, claimed_at)
SELECT DISTINCT ON (device_id, day) device_id, day, user_id, received_at
FROM step_reports
ORDER BY device_id, day, received_at, user_id;
