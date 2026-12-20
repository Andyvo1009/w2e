ALTER TABLE users
    ADD COLUMN daily_step_goal INTEGER
    CONSTRAINT users_daily_step_goal_positive CHECK (daily_step_goal > 0);
