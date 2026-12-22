CREATE INDEX auth_identities_user_id_idx ON auth_identities (user_id);

CREATE TABLE health_consents (
    user_id        UUID PRIMARY KEY REFERENCES users (id) ON DELETE CASCADE,
    status         TEXT NOT NULL CHECK (status IN ('granted', 'denied', 'revoked')),
    policy_version INTEGER,
    updated_at     TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
    CHECK (
        (status = 'denied' AND policy_version IS NULL) OR
        (status IN ('granted', 'revoked') AND policy_version IS NOT NULL AND policy_version > 0)
    )
);
