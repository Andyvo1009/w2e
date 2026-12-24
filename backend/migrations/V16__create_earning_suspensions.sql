-- Whether each account's earning is suspended. While it is, step sync still records
-- daily awards but credits nothing; restoring earning credits the held points.
-- An account without a row has never been suspended.
CREATE TABLE earning_status (
    user_id    UUID PRIMARY KEY REFERENCES users (id) ON DELETE CASCADE,
    suspended  BOOLEAN NOT NULL,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Append-only audit trail of operators suspending and restoring earning.
CREATE TABLE earning_status_changes (
    id          BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    user_id     UUID NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    operator_id UUID NOT NULL, -- no foreign key: the record outlives the operator's account
    suspended   BOOLEAN NOT NULL,
    note        TEXT NOT NULL CHECK (char_length(note) BETWEEN 1 AND 500),
    created_at  TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp()
);

CREATE INDEX earning_status_changes_user_id_idx ON earning_status_changes (user_id, id DESC);

-- Changes are never edited or removed, except when deleting an account cascades.
CREATE FUNCTION earning_status_changes_append_only() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
    IF TG_OP = 'DELETE' AND NOT EXISTS (SELECT 1 FROM users WHERE id = OLD.user_id) THEN
        RETURN OLD;
    END IF;
    RAISE EXCEPTION 'earning status changes are append-only' USING ERRCODE = 'restrict_violation';
END;
$$;

CREATE TRIGGER earning_status_changes_append_only
    BEFORE UPDATE OR DELETE ON earning_status_changes
    FOR EACH ROW EXECUTE FUNCTION earning_status_changes_append_only();

CREATE TRIGGER earning_status_changes_no_truncate
    BEFORE TRUNCATE ON earning_status_changes
    FOR EACH STATEMENT EXECUTE FUNCTION earning_status_changes_append_only();
