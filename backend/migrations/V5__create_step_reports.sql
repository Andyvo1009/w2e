CREATE TABLE step_reports (
    user_id     UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    day         DATE NOT NULL,        -- calendar day in Asia/Ho_Chi_Minh
    source      TEXT NOT NULL CHECK (source IN ('healthkit', 'health_connect')),
    device_id   UUID NOT NULL,        -- random ID the app creates per install
    steps       INTEGER NOT NULL CHECK (steps >= 0),
    observed_at TIMESTAMPTZ NOT NULL, -- when the device read the total
    received_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (user_id, day, source, device_id)
);
