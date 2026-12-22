package service

import "time"

type User struct {
	ID            string `json:"id"`
	Email         string `json:"email"`
	FullName      string `json:"full_name"`
	DailyStepGoal *int32 `json:"daily_step_goal"`
}

type SessionRecord struct {
	ID   string
	User User
}

type Session struct {
	AccessToken  string `json:"access_token"`
	RefreshToken string `json:"refresh_token"`
	ExpiresIn    int    `json:"expires_in"`
	User         User   `json:"user"`
}

type HealthConsent struct {
	Status        string     `json:"status"`
	PolicyVersion *int       `json:"policy_version"`
	UpdatedAt     *time.Time `json:"updated_at"`
}
