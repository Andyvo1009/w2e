-- When the person signed in. Refreshing a session keeps its row, so this does not move.
-- Older sessions have no time and never count as recent. The default is added separately,
-- because one statement would fill in the time of this migration.
ALTER TABLE auth_sessions ADD COLUMN created_at TIMESTAMPTZ;
ALTER TABLE auth_sessions ALTER COLUMN created_at SET DEFAULT NOW();

-- An account has at most one identity per sign-in method. V1 already makes sure that an
-- identity belongs to one account.
ALTER TABLE auth_identities
    ADD CONSTRAINT auth_identities_user_id_provider_key UNIQUE (user_id, provider);

ALTER TABLE auth_email_codes
    DROP CONSTRAINT auth_email_codes_purpose_check,
    ADD CONSTRAINT auth_email_codes_purpose_check CHECK (purpose IN ('sign_in', 'password', 'link'));
