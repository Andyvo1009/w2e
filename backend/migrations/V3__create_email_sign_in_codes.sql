CREATE TABLE IF NOT EXISTS auth_email_codes (
    email              TEXT PRIMARY KEY,
    code_hash          BYTEA NOT NULL,
    expires_at         TIMESTAMPTZ NOT NULL,
    next_send_at       TIMESTAMPTZ NOT NULL,
    attempts_remaining SMALLINT NOT NULL CHECK (attempts_remaining BETWEEN 0 AND 5)
);
