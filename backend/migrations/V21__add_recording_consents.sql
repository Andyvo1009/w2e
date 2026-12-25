-- Whether a user agreed to upload finished recordings, like health_consents. Uploads
-- without a grant of the current version are rejected.
CREATE TABLE recording_consents (
    user_id        UUID PRIMARY KEY REFERENCES users (id) ON DELETE CASCADE,
    status         TEXT NOT NULL CHECK (status IN ('granted', 'denied', 'revoked')),
    policy_version INTEGER,
    updated_at     TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
    CHECK (
        (status = 'denied' AND policy_version IS NULL) OR
        (status IN ('granted', 'revoked') AND policy_version IS NOT NULL AND policy_version > 0)
    )
);
