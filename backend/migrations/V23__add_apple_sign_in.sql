-- The Apple refresh token, encrypted by the API. It is only used to revoke Apple's
-- authorization when the account is deleted.
ALTER TABLE auth_identities ADD COLUMN apple_refresh_token BYTEA;

-- Nonces of identity tokens that were already used, kept until the token expires.
CREATE TABLE apple_used_nonces (
    nonce_hash BYTEA PRIMARY KEY,
    expires_at TIMESTAMPTZ NOT NULL
);

-- Encrypted Apple tokens of deleted accounts that are waiting to be revoked. A row says
-- nothing about whose account it was, and is removed once Apple confirms.
CREATE TABLE apple_revocations (
    id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    refresh_token BYTEA NOT NULL,
    created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    attempted_at  TIMESTAMPTZ
);
