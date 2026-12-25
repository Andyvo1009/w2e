package activity

import (
	"context"
	"time"

	"github.com/jackc/pgx/v5"
)

// defaultStepGoal applies while a user has no goal. The app suggests the same number.
const defaultStepGoal = 8000

// Streak is a run of consecutive days whose eligible steps reached that day's goal.
type Streak struct {
	// Current is the run that ends today, or yesterday while today's goal is not reached yet.
	Current int32
	Longest int32
	// Week holds today and the 6 days before it, oldest first.
	Week []GoalDay
}

// GoalDay is a day's eligible steps against the goal that applied on it.
// Steps is nil when nothing was synced for the day.
type GoalDay struct {
	Day   time.Time
	Steps *int32
	Goal  int32
}

func (d GoalDay) reached() bool {
	return d.Steps != nil && *d.Steps >= d.Goal
}

// Streak calculates the user's streak up to today from the stored totals each time, so a
// late or corrected total needs no repair step and a repeated sync cannot count twice.
func (r *PostgresRepo) Streak(ctx context.Context, userID string, today time.Time) (Streak, error) {
	rows, err := r.db.Query(ctx, `
		WITH days AS (
			SELECT day, MAX(steps - COALESCE(manual_steps, 0)) AS steps
			FROM step_reports
			WHERE user_id = $1 AND day <= $2
			GROUP BY day
		), reached AS (
			-- Consecutive days share the same run.
			SELECT day, day - ROW_NUMBER() OVER (ORDER BY day)::integer AS run
			FROM days
			WHERE steps >= COALESCE((
				SELECT goal FROM step_goal_changes
				WHERE user_id = $1 AND effective_day <= days.day
				ORDER BY effective_day DESC LIMIT 1
			), $3)
		), runs AS (
			SELECT COUNT(*)::integer AS length, MAX(day) AS last_day FROM reached GROUP BY run
		), streak AS (
			SELECT COALESCE(MAX(length) FILTER (WHERE last_day >= $2::date - 1), 0) AS current,
				COALESCE(MAX(length), 0) AS longest
			FROM runs
		)
		SELECT streak.current, streak.longest, week.day, days.steps, COALESCE((
			SELECT goal FROM step_goal_changes
			WHERE user_id = $1 AND effective_day <= week.day
			ORDER BY effective_day DESC LIMIT 1
		), $3)
		FROM streak
		CROSS JOIN (SELECT $2::date - n AS day FROM generate_series(0, 6) AS n) AS week
		LEFT JOIN days ON days.day = week.day
		ORDER BY week.day
	`, userID, today, defaultStepGoal)
	if err != nil {
		return Streak{}, err
	}
	var streak Streak
	var day GoalDay
	_, err = pgx.ForEachRow(rows, []any{&streak.Current, &streak.Longest, &day.Day, &day.Steps, &day.Goal}, func() error {
		streak.Week = append(streak.Week, day)
		return nil
	})
	return streak, err
}

// Streak returns the user's streak as of the current day in Vietnam.
func (s *Service) Streak(ctx context.Context, userID string) (Streak, error) {
	return s.repo.Streak(ctx, userID, s.today())
}
