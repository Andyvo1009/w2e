-- Read-only checks that points and vouchers add up. Every row should show 0 problems.
-- The output holds counts only: no names, emails, codes or step data.
BEGIN TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY;

SELECT 'wallet balance differs from the sum of its ledger' AS check, COUNT(*) AS problems
FROM wallets w
WHERE w.balance <> (SELECT COALESCE(SUM(amount), 0) FROM points_ledger_entries l WHERE l.user_id = w.user_id)
UNION ALL
SELECT 'ledger entries without a wallet', COUNT(*)
FROM points_ledger_entries l
WHERE NOT EXISTS (SELECT 1 FROM wallets w WHERE w.user_id = l.user_id)
UNION ALL
SELECT 'ledger entry does not follow from the one before it', COUNT(*)
FROM (
    SELECT balance_after - amount AS before,
           COALESCE(LAG(balance_after) OVER (PARTITION BY user_id ORDER BY id), 0) AS previous
    FROM points_ledger_entries
) entries
WHERE before <> previous
UNION ALL
SELECT 'redemption without one matching debit', COUNT(*)
FROM voucher_redemptions r
WHERE (
    SELECT COUNT(*) FROM points_ledger_entries l
    WHERE l.user_id = r.user_id AND l.reason = 'redemption' AND l.reference = r.id::text AND l.amount = -r.points_price
) <> 1
UNION ALL
SELECT 'redemption debit without a redemption', COUNT(*)
FROM points_ledger_entries l
WHERE l.reason = 'redemption'
  AND NOT EXISTS (SELECT 1 FROM voucher_redemptions r WHERE r.id::text = l.reference AND r.user_id = l.user_id)
UNION ALL
SELECT 'redeemed code still counted as stock', COUNT(*)
FROM voucher_redemptions r JOIN voucher_codes c ON c.id = r.code_id
WHERE c.assigned_at IS NULL
UNION ALL
-- A suspended user's points are held, so they are left out, and so are days on hold or rejected.
SELECT 'daily award not fully credited', COUNT(*)
FROM daily_point_awards a
WHERE NOT EXISTS (SELECT 1 FROM earning_status s WHERE s.user_id = a.user_id AND s.suspended)
  AND NOT EXISTS (SELECT 1 FROM blocked_award_days b WHERE b.user_id = a.user_id AND b.day = a.day)
  AND a.points > (
    SELECT COALESCE(SUM(amount), 0) FROM points_ledger_entries l
    WHERE l.user_id = a.user_id AND l.reason = 'daily_award' AND l.reference = a.day::text
)
UNION ALL
-- A reward can wait for a suspended account or a day on hold, or depend on a rejected day,
-- so it may have no credit yet.
SELECT 'challenge reward without exactly one matching credit', COUNT(*)
FROM challenge_rewards r
CROSS JOIN LATERAL (
    SELECT COUNT(*) AS credits, COUNT(*) FILTER (WHERE l.kind = 'credit' AND l.amount = r.points) AS matching
    FROM points_ledger_entries l
    WHERE l.user_id = r.user_id AND l.reason = 'challenge' AND l.reference = r.challenge_id::text
) ledger
WHERE (ledger.credits <> 1 OR ledger.matching <> 1)
  AND NOT (ledger.credits = 0 AND (
    EXISTS (SELECT 1 FROM earning_status s WHERE s.user_id = r.user_id AND s.suspended)
    OR EXISTS (
        SELECT 1 FROM uncredited_challenge_rewards u
        WHERE u.user_id = r.user_id AND u.challenge_id = r.challenge_id AND NOT u.payable
    )
  ))
UNION ALL
SELECT 'challenge credit without a reward', COUNT(*)
FROM points_ledger_entries l
WHERE l.reason = 'challenge'
  AND NOT EXISTS (SELECT 1 FROM challenge_rewards r WHERE r.challenge_id::text = l.reference AND r.user_id = l.user_id);

COMMIT;
