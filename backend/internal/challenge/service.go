package challenge

import (
	"context"
	"regexp"
	"strings"
	"time"
	_ "time/tzdata" // minimal server images may lack time zone data
	"unicode"
	"unicode/utf8"

	"github.com/jackc/pgx/v5"
)

var uuidPattern = regexp.MustCompile(`^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$`)

type Service struct {
	repo     *PostgresRepo
	location *time.Location
	now      func() time.Time
}

func NewService(repo *PostgresRepo) (*Service, error) {
	location, err := time.LoadLocation("Asia/Ho_Chi_Minh")
	if err != nil {
		return nil, err
	}
	return &Service{repo: repo, location: location, now: time.Now}, nil
}

// Progress returns the challenge to show the user now: the current one, else the next,
// else the one that finished last. It returns nil when there is none.
func (s *Service) Progress(ctx context.Context, userID string) (*Progress, error) {
	return s.repo.progress(ctx, userID, s.today())
}

// RecordRewardsTx records, inside the transaction that awards a sync's days, the rewards
// that the user has now reached. Each user gets a challenge's reward once. Lower steps
// later do not take it back.
func (s *Service) RecordRewardsTx(ctx context.Context, tx pgx.Tx, userID string, days []time.Time) error {
	return s.repo.recordRewardsTx(ctx, tx, userID, days)
}

// PayableRewardsTx returns the recorded rewards that are not in the wallet and do not
// depend on a day that is on hold or rejected.
func (s *Service) PayableRewardsTx(ctx context.Context, tx pgx.Tx, userID string) ([]Reward, error) {
	return s.repo.payableRewardsTx(ctx, tx, userID)
}

// Uncredited adds up the recorded rewards that are not in the wallet. Rejected ones only
// count when their day was rejected after rejectedSince.
func (s *Service) Uncredited(ctx context.Context, userID string, rejectedSince time.Time) (Uncredited, error) {
	return s.repo.uncredited(ctx, userID, rejectedSince)
}

// List returns one page of challenges, latest first day first, and whether more follow.
// Pages start at 1.
func (s *Service) List(ctx context.Context, page, limit int) (challenges []Listed, more bool, err error) {
	found, err := s.repo.list(ctx, (page-1)*limit, limit+1)
	if err != nil {
		return nil, false, err
	}
	if len(found) > limit {
		found, more = found[:limit], true
	}
	today := s.today()
	challenges = make([]Listed, len(found))
	for i, c := range found {
		challenges[i] = Listed{c, c.status(today)}
	}
	return challenges, more, nil
}

// Get returns ErrNotFound when no challenge has the ID.
func (s *Service) Get(ctx context.Context, id string) (Listed, error) {
	if !uuidPattern.MatchString(id) {
		return Listed{}, ErrNotFound
	}
	c, err := s.repo.get(ctx, id)
	return Listed{c, c.status(s.today())}, err
}

// Create saves a challenge that users cannot see until it is turned on. Sending the same
// ID again does not create a second one.
func (s *Service) Create(ctx context.Context, id string, details Details) error {
	if !uuidPattern.MatchString(id) {
		return ErrNotFound
	}
	if invalid := details.clean(s.today()); len(invalid) > 0 {
		return invalid
	}
	return s.repo.create(ctx, id, details)
}

// Update changes a challenge. Once it has started, only its title can change.
func (s *Service) Update(ctx context.Context, id string, details Details) error {
	if !uuidPattern.MatchString(id) {
		return ErrNotFound
	}
	return s.repo.change(ctx, id, func(c *Challenge) error {
		today := s.today()
		if !c.status(today).Started() {
			if invalid := details.clean(today); len(invalid) > 0 {
				return invalid
			}
			c.Details = details
			return nil
		}
		if !details.sameRules(c.Details) {
			return ErrStarted
		}
		title, ok := cleanTitle(details.Title)
		if !ok {
			return InvalidFieldsError{FieldTitle}
		}
		c.Title = title
		return nil
	})
}

// SetActive shows or hides a challenge. It can only be turned on until its first day, and
// turning it off once it has started is final, so its rules never change under a user.
// Rewards that users already reached stay theirs.
func (s *Service) SetActive(ctx context.Context, id string, active bool) error {
	if !uuidPattern.MatchString(id) {
		return ErrNotFound
	}
	return s.repo.change(ctx, id, func(c *Challenge) error {
		today := s.today()
		switch {
		case active == c.Active:
			return nil
		case !active:
			c.Stopped = c.status(today).Started()
		case c.Stopped:
			return ErrStarted
		case c.FirstDay.Before(today):
			return ErrFirstDayPassed
		}
		c.Active = active
		return nil
	})
}

// clean trims the title and returns the fields that are not acceptable.
func (d *Details) clean(today time.Time) (invalid InvalidFieldsError) {
	title, ok := cleanTitle(d.Title)
	if !ok {
		invalid = append(invalid, FieldTitle)
	}
	d.Title = title
	if d.FirstDay.Before(today) {
		invalid = append(invalid, FieldFirstDay)
	}
	if d.LastDay.Before(d.FirstDay) || !d.LastDay.Before(d.FirstDay.AddDate(0, 0, maxDays)) {
		invalid = append(invalid, FieldLastDay)
	}
	if d.TargetSteps < 1 || d.TargetSteps > maxTargetSteps {
		invalid = append(invalid, FieldTargetSteps)
	}
	if d.Reward != nil && (*d.Reward < 1 || *d.Reward > maxReward) {
		invalid = append(invalid, FieldReward)
	}
	return invalid
}

func cleanTitle(title string) (string, bool) {
	title = strings.TrimSpace(title)
	return title, title != "" && utf8.ValidString(title) && utf8.RuneCountInString(title) <= maxTitleLength &&
		!strings.ContainsFunc(title, unicode.IsControl)
}

// today returns the current day in Vietnam as midnight UTC, the way pgx reads a DATE.
func (s *Service) today() time.Time {
	year, month, day := s.now().In(s.location).Date()
	return time.Date(year, month, day, 0, 0, 0, 0, time.UTC)
}
