-- A user's spendable points. Writers lock this row before posting to the ledger,
-- so the balance always equals the sum of the user's ledger entries.
CREATE TABLE wallets (
    user_id    UUID PRIMARY KEY REFERENCES users (id) ON DELETE CASCADE,
    balance    INTEGER NOT NULL DEFAULT 0 CHECK (balance >= 0),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp()
);

-- Append-only record of every change to a wallet.
CREATE TABLE points_ledger_entries (
    id              BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    user_id         UUID NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    kind            TEXT NOT NULL CHECK (kind IN ('credit', 'debit', 'adjustment')),
    amount          INTEGER NOT NULL CHECK (amount <> 0),
    balance_after   INTEGER NOT NULL CHECK (balance_after >= 0),
    reason          TEXT NOT NULL CHECK (reason IN ('daily_award', 'redemption', 'adjustment')),
    reference       TEXT NOT NULL,
    idempotency_key TEXT NOT NULL CHECK (idempotency_key <> ''),
    created_at      TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
    CHECK (kind <> 'credit' OR amount > 0),
    CHECK (kind <> 'debit' OR amount < 0),
    UNIQUE (user_id, idempotency_key)
);

CREATE INDEX points_ledger_entries_user_id_idx ON points_ledger_entries (user_id, id DESC);

-- Entries are never changed or removed. The one exception is account deletion:
-- once the user row is gone, the cascade may delete that user's entries.
CREATE FUNCTION points_ledger_entries_append_only() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
    IF TG_OP = 'DELETE' AND NOT EXISTS (SELECT 1 FROM users WHERE id = OLD.user_id) THEN
        RETURN OLD;
    END IF;
    RAISE EXCEPTION 'points ledger entries are append-only' USING ERRCODE = 'restrict_violation';
END;
$$;

CREATE TRIGGER points_ledger_entries_append_only
    BEFORE UPDATE OR DELETE ON points_ledger_entries
    FOR EACH ROW EXECUTE FUNCTION points_ledger_entries_append_only();

CREATE TRIGGER points_ledger_entries_no_truncate
    BEFORE TRUNCATE ON points_ledger_entries
    FOR EACH STATEMENT EXECUTE FUNCTION points_ledger_entries_append_only();
