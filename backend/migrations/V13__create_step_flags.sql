-- Step totals that broke an abuse rule. A flag never changes points; operators
-- review it. Each rule is recorded once per user and day, with the first total
-- that broke it. Totals that break impossible_volume are not stored as steps.
CREATE TABLE step_flags (
    id         BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    user_id    UUID NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    day        DATE NOT NULL, -- calendar day in Asia/Ho_Chi_Minh
    rule       TEXT NOT NULL CHECK (rule IN ('impossible_volume', 'high_volume', 'high_rate', 'step_jump')),
    steps      INTEGER NOT NULL CHECK (steps >= 0),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (user_id, day, rule)
);

-- Append-only audit trail of operator decisions. The latest review of a flag applies.
CREATE TABLE step_flag_reviews (
    id          BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    flag_id     BIGINT NOT NULL REFERENCES step_flags (id) ON DELETE CASCADE,
    operator_id UUID NOT NULL, -- no foreign key: the record outlives the operator's account
    decision    TEXT NOT NULL CHECK (decision IN ('cleared', 'confirmed')),
    note        TEXT NOT NULL CHECK (char_length(note) <= 500),
    created_at  TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp()
);

CREATE INDEX step_flag_reviews_flag_id_idx ON step_flag_reviews (flag_id, id DESC);

-- Reviews are never changed or removed, except when deleting an account cascades
-- through its flags.
CREATE FUNCTION step_flag_reviews_append_only() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
    IF TG_OP = 'DELETE' AND NOT EXISTS (SELECT 1 FROM step_flags WHERE id = OLD.flag_id) THEN
        RETURN OLD;
    END IF;
    RAISE EXCEPTION 'step flag reviews are append-only' USING ERRCODE = 'restrict_violation';
END;
$$;

CREATE TRIGGER step_flag_reviews_append_only
    BEFORE UPDATE OR DELETE ON step_flag_reviews
    FOR EACH ROW EXECUTE FUNCTION step_flag_reviews_append_only();

CREATE TRIGGER step_flag_reviews_no_truncate
    BEFORE TRUNCATE ON step_flag_reviews
    FOR EACH STATEMENT EXECUTE FUNCTION step_flag_reviews_append_only();
