-- Versioned earning policy. A day earns under the latest policy effective on or before it.
CREATE TABLE earning_policies (
    version         INTEGER PRIMARY KEY CHECK (version > 0),
    steps_per_point INTEGER NOT NULL CHECK (steps_per_point > 0),
    daily_cap       INTEGER NOT NULL CHECK (daily_cap > 0),
    effective_from  DATE NOT NULL UNIQUE -- calendar day in Asia/Ho_Chi_Minh
);

-- v1: 1,000 steps = 10 points, rounded down per full 100 steps, at most 100 points a day.
INSERT INTO earning_policies (version, steps_per_point, daily_cap, effective_from)
VALUES (1, 100, 100, DATE '2026-01-01');

-- Points awarded for one earning day. The ledger (#12) posts these as credits.
CREATE TABLE daily_point_awards (
    user_id        UUID NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    day            DATE NOT NULL, -- calendar day in Asia/Ho_Chi_Minh
    policy_version INTEGER NOT NULL REFERENCES earning_policies (version),
    eligible_steps INTEGER NOT NULL CHECK (eligible_steps >= 0),
    points         INTEGER NOT NULL CHECK (points >= 0),
    awarded_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (user_id, day)
);
