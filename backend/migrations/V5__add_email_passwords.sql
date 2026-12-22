ALTER TABLE users ADD COLUMN password_hash TEXT;

ALTER TABLE auth_email_codes
    ADD COLUMN purpose TEXT NOT NULL DEFAULT 'sign_in'
    CHECK (purpose IN ('sign_in', 'password'));

CREATE TABLE auth_password_attempts (
    email_hash BYTEA PRIMARY KEY,
    attempts   SMALLINT NOT NULL CHECK (attempts > 0),
    reset_at   TIMESTAMPTZ NOT NULL
);

CREATE INDEX auth_password_attempts_reset_at_idx ON auth_password_attempts (reset_at);
