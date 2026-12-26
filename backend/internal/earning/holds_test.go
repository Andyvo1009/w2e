package earning

import (
	"errors"
	"slices"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/Andyvo1009/w2e/backend/internal/wallet"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

const otherOperatorID = "00000000-0000-4000-8000-0000000000bb"

func addFlag(t *testing.T, pool *pgxpool.Pool, userID string, day time.Time, rule string) int64 {
	t.Helper()
	var id int64
	require.NoError(t, pool.QueryRow(t.Context(), `
		INSERT INTO step_flags (user_id, day, rule, steps) VALUES ($1, $2, $3, 60000) RETURNING id
	`, userID, day, rule).Scan(&id))
	return id
}

// openHold returns the ID of the user's hold on the day, or 0 when it has none.
func openHold(t *testing.T, pool *pgxpool.Pool, userID string, day time.Time) int64 {
	t.Helper()
	var id int64
	require.NoError(t, pool.QueryRow(t.Context(), `
		SELECT COALESCE((SELECT id FROM award_holds WHERE user_id = $1 AND day = $2), 0)
	`, userID, day).Scan(&id))
	return id
}

func approve(note string) HoldDecision {
	return HoldDecision{Decision: DecisionApproved, OperatorID: operatorID, Note: note}
}

func reject(note string) HoldDecision {
	return HoldDecision{Decision: DecisionRejected, OperatorID: operatorID, Note: note}
}

func award(t *testing.T, service *Service, userID string, day time.Time, steps int32) Award {
	t.Helper()
	awards, err := service.AwardDays(t.Context(), userID, []DayTotal{{day, steps}})
	require.NoError(t, err)
	require.Len(t, awards, 1)
	return awards[0]
}

func TestSuspicious(t *testing.T) {
	for _, test := range []struct {
		rules string
		want  bool
	}{
		{"", false},
		{"impossible_volume", true},
		{"high_volume", true},
		{"high_rate", true},
		{"step_jump", false},
		{"gps_speed", false},
		{"gps_errors", false},
		{"gps_distance", false},
		{"gps_speed gps_errors gps_distance", false},
		{"step_jump gps_errors", false},
		{"step_jump gps_speed", true},
		{"gps_distance step_jump", true},
		{"step_jump high_volume", true},
		{"unknown", false},
	} {
		assert.Equal(t, test.want, Suspicious(strings.Fields(test.rules)), test.rules)
	}
}

func TestHoldCoversOnlyTheRestOfTheDay(t *testing.T) {
	ctx := t.Context()
	pool := testPool(t)
	service := testService(t, pool)
	walker := createUser(t, pool)
	before, day := date(2026, 12, 20), date(2026, 12, 21)

	award(t, service, walker, day, 3_000)
	addFlag(t, pool, walker, day, "high_volume")
	assert.EqualValues(t, 30, award(t, service, walker, day, 3_000).Points)
	assert.Zero(t, openHold(t, pool, walker, day), "a day that is fully credited has nothing to hold")

	assert.EqualValues(t, 80, award(t, service, walker, day, 8_000).Points, "the award should include points on hold")
	award(t, service, walker, before, 5_000)
	assert.EqualValues(t, 80, balance(t, pool, walker), "earlier credits stay and other days earn at once")
	hold, err := service.Hold(ctx, walker)
	require.NoError(t, err)
	assert.Equal(t, wallet.Hold{Active: true, Points: 50}, hold)
	status, err := service.Status(ctx, walker, 10)
	require.NoError(t, err)
	assert.Equal(t, Status{UnderReview: 50, Changes: []StatusChange{}}, status, "restoring earning has nothing to credit")

	award(t, service, walker, day, 9_000)
	award(t, service, walker, day, 1_000)
	hold, err = service.Hold(ctx, walker)
	require.NoError(t, err)
	assert.EqualValues(t, 60, hold.Points, "a higher total should add to the hold and a lower one should not take from it")

	id := openHold(t, pool, walker, day)
	require.NoError(t, service.DecideHold(ctx, id, approve(" Charity walk ")))
	require.NoError(t, service.DecideHold(ctx, id, approve("Charity walk")), "a retry should be safe")
	assert.EqualValues(t, 140, requireBalanceMatchesAwards(t, pool, walker))
	award(t, service, walker, day, 60_000)
	assert.EqualValues(t, 150, requireBalanceMatchesAwards(t, pool, walker), "an approved day should earn normally again")
	hold, err = service.Hold(ctx, walker)
	require.NoError(t, err)
	assert.Zero(t, hold)
}

func TestRejectedPointsNeverArrive(t *testing.T) {
	ctx := t.Context()
	pool := testPool(t)
	service := testService(t, pool)
	walker := createUser(t, pool)
	day, next := date(2026, 12, 21), date(2026, 12, 22)

	award(t, service, walker, day, 2_000)
	addFlag(t, pool, walker, day, "high_rate")
	award(t, service, walker, day, 7_000)
	id := openHold(t, pool, walker, day)
	require.NoError(t, service.DecideHold(ctx, id, reject("Shaken phone")))
	require.NoError(t, service.DecideHold(ctx, id, reject("Shaken phone")))
	assert.EqualValues(t, 20, balance(t, pool, walker), "points already in the wallet stay")

	assert.EqualValues(t, 20, award(t, service, walker, day, 9_000).Points, "a rejected day should show only what it earned")
	today, err := service.DayAward(ctx, walker, day)
	require.NoError(t, err)
	assert.EqualValues(t, 20, today.Points)
	hold, err := service.Hold(ctx, walker)
	require.NoError(t, err)
	assert.Equal(t, wallet.Hold{Rejected: 70}, hold, "rejected points are not pending")

	// Suspending and restoring must not bring them back.
	require.NoError(t, service.SetSuspended(ctx, walker, operatorID, true, "Review"))
	award(t, service, walker, next, 4_000)
	status, err := service.Status(ctx, walker, 10)
	require.NoError(t, err)
	assert.EqualValues(t, 40, status.Held)
	require.NoError(t, service.SetSuspended(ctx, walker, operatorID, false, "Cleared"))
	assert.EqualValues(t, 60, balance(t, pool, walker))
	assert.ErrorIs(t, service.DecideHold(ctx, id, approve("Changed my mind")), ErrHoldDecided)
	assert.EqualValues(t, 60, balance(t, pool, walker))
}

func TestWeakOrClearedFlagsHoldNothing(t *testing.T) {
	pool := testPool(t)
	service := testService(t, pool)
	walker := createUser(t, pool)
	day := date(2026, 12, 21)

	addFlag(t, pool, walker, day, "step_jump")
	addFlag(t, pool, walker, day, "gps_errors")
	award(t, service, walker, day, 2_000)
	assert.EqualValues(t, 20, balance(t, pool, walker), "one weak signal should not hold points")

	flag := addFlag(t, pool, walker, day, "gps_speed")
	for _, decision := range []string{"confirmed", "cleared"} {
		_, err := pool.Exec(t.Context(), `
			INSERT INTO step_flag_reviews (flag_id, operator_id, decision, note) VALUES ($1, $2, $3, '')
		`, flag, operatorID, decision)
		require.NoError(t, err)
	}
	award(t, service, walker, day, 3_000)
	assert.EqualValues(t, 30, balance(t, pool, walker), "a flag that an operator cleared should not count")

	addFlag(t, pool, walker, day, "gps_distance")
	award(t, service, walker, day, 4_000)
	assert.EqualValues(t, 30, balance(t, pool, walker), "a jump beside a GPS rule should hold the rest")
}

func TestHoldAndSuspensionTogether(t *testing.T) {
	ctx := t.Context()
	pool := testPool(t)
	service := testService(t, pool)
	walker := createUser(t, pool)
	first, second := date(2026, 12, 20), date(2026, 12, 21)
	for _, day := range []time.Time{first, second} {
		addFlag(t, pool, walker, day, "high_volume")
		award(t, service, walker, day, 5_000)
	}

	require.NoError(t, service.SetSuspended(ctx, walker, operatorID, true, "Review"))
	require.NoError(t, service.DecideHold(ctx, openHold(t, pool, walker, first), approve("Genuine")))
	assert.Zero(t, balance(t, pool, walker), "a suspended account should not be credited")
	hold, err := service.Hold(ctx, walker)
	require.NoError(t, err)
	assert.Equal(t, wallet.Hold{Active: true, Points: 100}, hold)
	status, err := service.Status(ctx, walker, 10)
	require.NoError(t, err)
	assert.EqualValues(t, 50, status.Held)
	assert.EqualValues(t, 50, status.UnderReview)

	require.NoError(t, service.SetSuspended(ctx, walker, operatorID, false, "Cleared"))
	assert.EqualValues(t, 50, balance(t, pool, walker), "restoring should leave the undecided day on hold")
	require.NoError(t, service.DecideHold(ctx, openHold(t, pool, walker, second), approve("Genuine")))
	assert.EqualValues(t, 100, requireBalanceMatchesAwards(t, pool, walker))
}

func TestDecisionValidation(t *testing.T) {
	ctx := t.Context()
	pool := testPool(t)
	service := testService(t, pool)
	walker := createUser(t, pool)
	day := date(2026, 12, 21)
	addFlag(t, pool, walker, day, "high_volume")
	award(t, service, walker, day, 5_000)
	id := openHold(t, pool, walker, day)

	for _, note := range []string{"", "  ", strings.Repeat("a", 501), "bad\x00note"} {
		assert.ErrorIs(t, service.DecideHold(ctx, id, approve(note)), ErrInvalidNote)
	}
	assert.ErrorIs(t, service.DecideHold(ctx, id, HoldDecision{Decision: "maybe", OperatorID: operatorID, Note: "x"}), ErrInvalidDecision)
	assert.ErrorIs(t, service.DecideHold(ctx, id, HoldDecision{Decision: DecisionApproved, Note: "x"}), ErrInvalidNote, "only the timer decides without an operator")
	assert.ErrorIs(t, service.DecideHold(ctx, 1<<62, approve("x")), ErrHoldNotFound)
	assert.Zero(t, balance(t, pool, walker))
}

func TestConcurrentDecisionsAndSyncs(t *testing.T) {
	ctx := t.Context()
	pool := testPool(t)
	service := testService(t, pool)
	day := date(2026, 12, 21)

	for range 5 {
		walker := createUser(t, pool)
		addFlag(t, pool, walker, day, "high_volume")
		award(t, service, walker, day, 1_000)
		id := openHold(t, pool, walker, day)

		var wg sync.WaitGroup
		results := make([]error, 6)
		for i := range results {
			decision := approve("Genuine")
			if i%2 == 1 {
				decision = HoldDecision{Decision: DecisionRejected, OperatorID: otherOperatorID, Note: "Fake"}
			}
			wg.Go(func() { results[i] = service.DecideHold(ctx, id, decision) })
		}
		for i := range 8 {
			wg.Go(func() {
				_, err := service.AwardDays(ctx, walker, []DayTotal{{day, int32(2_000 + i*1_000)}})
				assert.NoError(t, err)
			})
		}
		wg.Wait()

		var decision Decision
		require.NoError(t, pool.QueryRow(ctx, "SELECT decision FROM award_hold_decisions WHERE hold_id = $1", id).Scan(&decision))
		for i, err := range results {
			if (i%2 == 0) == (decision == DecisionApproved) {
				assert.NoError(t, err, "the same decision again should be a safe retry")
			} else {
				assert.ErrorIs(t, err, ErrHoldDecided)
			}
		}
		if decision == DecisionApproved {
			assert.EqualValues(t, 90, requireBalanceMatchesAwards(t, pool, walker), "no sync should be lost or paid twice")
		} else {
			assert.Zero(t, balance(t, pool, walker))
		}
	}
}

func TestOverdueHoldsAreReleasedOnce(t *testing.T) {
	ctx := t.Context()
	pool := testPool(t)
	service := testService(t, pool)
	walker, waiting := createUser(t, pool), createUser(t, pool)
	day := date(2026, 12, 21)
	for _, user := range []string{walker, waiting} {
		addFlag(t, pool, user, day, "high_volume")
		award(t, service, user, day, 6_000)
	}
	var days float64
	require.NoError(t, pool.QueryRow(ctx, `
		SELECT (EXTRACT(EPOCH FROM release_at - created_at) / 86400)::float8 FROM award_holds WHERE user_id = $1
	`, waiting).Scan(&days))
	assert.InDelta(t, 7, days, 0.001)
	_, err := pool.Exec(ctx, "UPDATE award_holds SET created_at = NOW() - INTERVAL '8 days', release_at = NOW() - INTERVAL '1 day' WHERE user_id = $1", walker)
	require.NoError(t, err)

	var wg sync.WaitGroup
	for range 4 {
		wg.Go(func() {
			_, err := service.ReleaseOverdue(ctx)
			assert.NoError(t, err)
		})
	}
	wg.Wait()
	assert.EqualValues(t, 60, requireBalanceMatchesAwards(t, pool, walker))
	assert.Zero(t, balance(t, pool, waiting), "a hold should wait for its time")

	var operator *string
	var decision, note string
	var points int32
	require.NoError(t, pool.QueryRow(ctx, `
		SELECT d.operator_id::text, d.decision, d.note, d.points FROM award_hold_decisions d
		JOIN award_holds h ON h.id = d.hold_id WHERE h.user_id = $1
	`, walker).Scan(&operator, &decision, &note, &points))
	assert.Nil(t, operator, "the record should say that no operator decided")
	assert.Equal(t, "approved", decision)
	assert.EqualValues(t, 60, points)
	assert.ErrorIs(t, service.DecideHold(ctx, openHold(t, pool, walker, day), reject("Too late")), ErrHoldDecided)
}

func TestHoldsLists(t *testing.T) {
	ctx := t.Context()
	pool := testPool(t)
	service := testService(t, pool)
	walker := createUser(t, pool)
	var ids []int64
	for d := 18; d <= 20; d++ {
		addFlag(t, pool, walker, date(2026, 12, d), "high_volume")
		award(t, service, walker, date(2026, 12, d), 5_000)
		ids = append(ids, openHold(t, pool, walker, date(2026, 12, d)))
	}
	// Other tests share the database, so only this user's holds are compared.
	mine := func(decided bool, cursor int64) []int64 {
		t.Helper()
		holds, err := service.Holds(ctx, decided, cursor, 1_000)
		require.NoError(t, err)
		var found []int64
		for _, hold := range holds {
			if hold.UserID == walker {
				assert.EqualValues(t, 50, hold.Points)
				assert.Equal(t, decided, hold.Decision != nil)
				found = append(found, hold.ID)
			}
		}
		return found
	}
	assert.Equal(t, ids, mine(false, 0), "the oldest should come first")
	assert.Equal(t, ids[1:], mine(false, ids[0]))
	require.NoError(t, service.DecideHold(ctx, ids[0], approve("Genuine")))
	require.NoError(t, service.DecideHold(ctx, ids[1], reject("Fake")))
	assert.Equal(t, ids[2:], mine(false, 0))
	assert.Equal(t, []int64{ids[1], ids[0]}, mine(true, 0), "the newest should come first")
	assert.Equal(t, ids[:1], mine(true, ids[1]))
}

func TestHoldDecisionsAreAppendOnly(t *testing.T) {
	ctx := t.Context()
	pool := testPool(t)
	service := testService(t, pool)
	walker := createUser(t, pool)
	day := date(2026, 12, 21)
	addFlag(t, pool, walker, day, "high_volume")
	award(t, service, walker, day, 5_000)
	id := openHold(t, pool, walker, day)
	require.NoError(t, service.DecideHold(ctx, id, reject("Fake")))

	_, err := pool.Exec(ctx, "UPDATE award_hold_decisions SET decision = 'approved' WHERE hold_id = $1", id)
	assert.ErrorContains(t, err, "append-only")
	_, err = pool.Exec(ctx, "DELETE FROM award_hold_decisions WHERE hold_id = $1", id)
	assert.ErrorContains(t, err, "append-only")
	_, err = pool.Exec(ctx, "DELETE FROM users WHERE id = $1", walker)
	require.NoError(t, err, "deleting the account should remove its holds")
	assert.Zero(t, openHold(t, pool, walker, day))
}

func TestFailedCreditKeepsTheHoldOpen(t *testing.T) {
	ctx := t.Context()
	pool := testPool(t)
	service := testService(t, pool)
	walker := createUser(t, pool)
	day := date(2026, 12, 21)
	addFlag(t, pool, walker, day, "high_volume")
	award(t, service, walker, day, 5_000)
	id := openHold(t, pool, walker, day)

	failing := NewService(NewPostgresRepo(pool), failingLedger{}, service.challenges)
	require.Error(t, failing.DecideHold(ctx, id, approve("Genuine")))
	open, err := service.Holds(ctx, false, 0, 1_000)
	require.NoError(t, err)
	assert.True(t, slices.ContainsFunc(open, func(h DayHold) bool { return h.ID == id }), "an approval should not be saved without its credit")
	require.False(t, errors.Is(service.DecideHold(ctx, id, approve("Genuine")), ErrHoldDecided))
	assert.EqualValues(t, 50, requireBalanceMatchesAwards(t, pool, walker))
}
