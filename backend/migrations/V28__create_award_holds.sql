-- A day whose points wait for an operator because its step flags look suspicious. Only
-- points that had not reached the wallet are held; earlier credits stay. Rules approved
-- for the pilot on 26 December 2026.
CREATE TABLE award_holds (
    id         BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    user_id    UUID NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    day        DATE NOT NULL, -- calendar day in Asia/Ho_Chi_Minh
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    release_at TIMESTAMPTZ NOT NULL CHECK (release_at > created_at), -- released then if nobody decided
    UNIQUE (user_id, day)
);

CREATE INDEX award_holds_release_at_idx ON award_holds (release_at);

-- The decision on a hold. The primary key makes the first one final.
CREATE TABLE award_hold_decisions (
    hold_id     BIGINT PRIMARY KEY REFERENCES award_holds (id) ON DELETE CASCADE,
    decision    TEXT NOT NULL CHECK (decision IN ('approved', 'rejected')),
    operator_id UUID, -- no foreign key: the record outlives the operator's account. NULL is an automatic release
    note        TEXT NOT NULL,
    points      INTEGER NOT NULL CHECK (points >= 0), -- the day's points that were on hold, without challenge rewards
    created_at  TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
    CHECK (
        (operator_id IS NULL AND decision = 'approved' AND note = '')
        OR (operator_id IS NOT NULL AND char_length(note) BETWEEN 1 AND 500)
    )
);

-- Decisions are never changed or removed, except when deleting an account cascades
-- through its holds.
CREATE FUNCTION award_hold_decisions_append_only() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
    IF TG_OP = 'DELETE' AND NOT EXISTS (SELECT 1 FROM award_holds WHERE id = OLD.hold_id) THEN
        RETURN OLD;
    END IF;
    RAISE EXCEPTION 'award hold decisions are append-only' USING ERRCODE = 'restrict_violation';
END;
$$;

CREATE TRIGGER award_hold_decisions_append_only
    BEFORE UPDATE OR DELETE ON award_hold_decisions
    FOR EACH ROW EXECUTE FUNCTION award_hold_decisions_append_only();

CREATE TRIGGER award_hold_decisions_no_truncate
    BEFORE TRUNCATE ON award_hold_decisions
    FOR EACH STATEMENT EXECUTE FUNCTION award_hold_decisions_append_only();

-- Days that earn nothing for now (on hold) or for good (rejected).
CREATE VIEW blocked_award_days AS
SELECT h.user_id, h.day, d.hold_id IS NOT NULL AS rejected, d.created_at AS rejected_at
FROM award_holds h
LEFT JOIN award_hold_decisions d ON d.hold_id = h.id
WHERE d.decision IS DISTINCT FROM 'approved';

-- The part of each daily award that is not in the wallet: held, rejected, or waiting
-- for a suspended account.
CREATE VIEW uncredited_daily_awards AS
SELECT a.user_id, a.day, (a.points - COALESCE(l.credited, 0))::integer AS points
FROM daily_point_awards a
LEFT JOIN (
    SELECT user_id, reference, SUM(amount) AS credited
    FROM points_ledger_entries
    WHERE reason = 'daily_award'
    GROUP BY user_id, reference
) l ON l.user_id = a.user_id AND l.reference = to_char(a.day, 'YYYY-MM-DD')
WHERE a.points > COALESCE(l.credited, 0);

-- Challenge rewards that are not in the wallet. One is payable when the target is
-- reached without the blocked days, and on hold when approving days on hold could make
-- it payable. Otherwise it depended on a rejected day; later steps can still earn it.
CREATE VIEW uncredited_challenge_rewards AS
SELECT r.user_id, r.challenge_id, r.points, c.first_day, c.last_day, c.target_steps, state.payable,
    NOT state.payable AND (NOT walked.rejected OR walked.not_rejected >= c.target_steps) AS on_hold,
    walked.rejected_at
FROM challenge_rewards r
JOIN challenges c ON c.id = r.challenge_id
CROSS JOIN LATERAL (
    SELECT COALESCE(SUM(s.steps) FILTER (WHERE b.day IS NULL), 0) AS unblocked,
        COALESCE(SUM(s.steps) FILTER (WHERE b.rejected IS NOT TRUE), 0) AS not_rejected,
        COALESCE(BOOL_OR(b.day IS NOT NULL), FALSE) AS blocked,
        COALESCE(BOOL_OR(b.rejected), FALSE) AS rejected,
        MAX(b.rejected_at) AS rejected_at
    FROM accepted_daily_steps s
    LEFT JOIN blocked_award_days b ON b.user_id = s.user_id AND b.day = s.day
    WHERE s.user_id = r.user_id AND s.day BETWEEN c.first_day AND c.last_day
) walked
CROSS JOIN LATERAL (SELECT NOT walked.blocked OR walked.unblocked >= c.target_steps AS payable) state
WHERE NOT EXISTS (
    SELECT 1 FROM points_ledger_entries l
    WHERE l.user_id = r.user_id AND l.reason = 'challenge' AND l.reference = r.challenge_id::text
);
