-- A personal step challenge that every user takes part in. Days are calendar days in
-- Asia/Ho_Chi_Minh and both ends count.
CREATE TABLE challenges (
    id            UUID PRIMARY KEY,
    title         TEXT NOT NULL CHECK (title <> ''),
    first_day     DATE NOT NULL,
    last_day      DATE NOT NULL,
    target_steps  INTEGER NOT NULL CHECK (target_steps > 0),
    reward_points INTEGER CHECK (reward_points > 0), -- NULL is a challenge just for fun
    active        BOOLEAN NOT NULL DEFAULT FALSE,
    stopped_at    TIMESTAMPTZ, -- turned off after it started, which is final
    created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CHECK (last_day >= first_day AND last_day - first_day < 31),
    CHECK (NOT active OR stopped_at IS NULL),
    -- At most one challenge that is on covers a day.
    CONSTRAINT challenges_no_overlap EXCLUDE USING gist (daterange(first_day, last_day, '[]') WITH &&) WHERE (active)
);

-- A user reached a challenge's target. Points are credited in the same transaction, or
-- held while the account's earning is suspended.
CREATE TABLE challenge_rewards (
    user_id      UUID NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    challenge_id UUID NOT NULL REFERENCES challenges (id),
    steps        INTEGER NOT NULL, -- the accepted steps that reached the target
    points       INTEGER NOT NULL CHECK (points > 0),
    created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (user_id, challenge_id)
);

CREATE INDEX challenge_rewards_challenge_id_idx ON challenge_rewards (challenge_id);

ALTER TABLE points_ledger_entries
    DROP CONSTRAINT points_ledger_entries_reason_check,
    ADD CONSTRAINT points_ledger_entries_reason_check
        CHECK (reason IN ('daily_award', 'redemption', 'adjustment', 'challenge'));

-- The reference is the challenge, so the ledger itself refuses to pay a user twice.
CREATE UNIQUE INDEX points_ledger_entries_challenge_key
    ON points_ledger_entries (user_id, reference) WHERE reason = 'challenge';

-- The accepted total of each day that daily awards and the streak also use: devices are
-- reconciled by their highest total, without the steps typed in by hand.
CREATE VIEW accepted_daily_steps AS
SELECT user_id, day, MAX(steps - COALESCE(manual_steps, 0)) AS steps
FROM step_reports
GROUP BY user_id, day;
