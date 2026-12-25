-- The daily step goal in force from a day on. A day keeps the goal it ended with, so a later
-- change never rewrites it. No row, or a NULL goal, means the default goal.
CREATE TABLE step_goal_changes (
    user_id       UUID NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    effective_day DATE NOT NULL, -- calendar day in Asia/Ho_Chi_Minh, or -infinity for every earlier day
    goal          INTEGER CHECK (goal > 0),
    PRIMARY KEY (user_id, effective_day)
);

-- A trigger records changes from every writer, in the transaction that changes the goal.
-- The last goal set during a day applies to that whole day. A goal set on the day the account
-- was created also covers the days before it, which the first sync can fill in.
CREATE FUNCTION record_step_goal_change() RETURNS TRIGGER
LANGUAGE plpgsql AS $$
DECLARE
    today DATE := (clock_timestamp() AT TIME ZONE 'Asia/Ho_Chi_Minh')::date;
BEGIN
    INSERT INTO step_goal_changes (user_id, effective_day, goal)
    VALUES (
        NEW.id,
        CASE WHEN (NEW.created_at AT TIME ZONE 'Asia/Ho_Chi_Minh')::date = today THEN '-infinity' ELSE today END,
        NEW.daily_step_goal
    )
    ON CONFLICT (user_id, effective_day) DO UPDATE SET goal = EXCLUDED.goal;
    RETURN NULL;
END;
$$;

CREATE TRIGGER users_record_step_goal_change
AFTER UPDATE OF daily_step_goal ON users
FOR EACH ROW WHEN (OLD.daily_step_goal IS DISTINCT FROM NEW.daily_step_goal)
EXECUTE FUNCTION record_step_goal_change();

-- Earlier goals are unknown, so the current one covers every day until its next change.
INSERT INTO step_goal_changes (user_id, effective_day, goal)
SELECT id, '-infinity', daily_step_goal FROM users WHERE daily_step_goal IS NOT NULL;
