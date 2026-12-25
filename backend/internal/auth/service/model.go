package service

import "time"

type User struct {
	ID            string `json:"id"`
	Email         string `json:"email"`
	FullName      string `json:"full_name"`
	DailyStepGoal *int32 `json:"daily_step_goal"`
	// Nil until the user finishes the first-time setup.
	OnboardedAt *time.Time `json:"onboarded_at"`
}

// Role controls access to operator tools. Customers can only use the app.
type Role string

const (
	RoleCustomer Role = "customer"
	RoleOperator Role = "operator"
)

type SessionRecord struct {
	ID   string
	User User
	// Role is read with the session on every authenticated request.
	// It is empty on records returned by RotateSession.
	Role Role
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

// Account is a user as operators see it.
type Account struct {
	User
	Role      Role
	CreatedAt time.Time
}
