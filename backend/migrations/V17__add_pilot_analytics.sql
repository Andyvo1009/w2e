-- Days, in Asia/Ho_Chi_Minh, on which each account used the app, for D1 and D7
-- retention. Only the date is kept: no times, devices or activity data.
CREATE TABLE user_active_days (
    user_id UUID NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    day     DATE NOT NULL,
    PRIMARY KEY (user_id, day)
);

-- Earlier activity: the sign-up day and each day the account synced steps.
INSERT INTO user_active_days (user_id, day)
SELECT id, (created_at AT TIME ZONE 'Asia/Ho_Chi_Minh')::date FROM users
UNION
SELECT user_id, (received_at AT TIME ZONE 'Asia/Ho_Chi_Minh')::date FROM step_reports
ON CONFLICT DO NOTHING;

-- What the pilot pays the partner for each redeemed code, in whole Vietnamese dong.
-- NULL means operators have not entered it yet.
ALTER TABLE voucher_campaigns
    ADD COLUMN unit_cost_vnd BIGINT CHECK (unit_cost_vnd >= 0);
