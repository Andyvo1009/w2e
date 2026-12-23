-- One row per voucher a user redeemed. The code's campaign identifies the voucher.
-- Deleting an account removes its redemptions; the codes stay assigned, so a code
-- that was already shown to someone is never handed out again.
CREATE TABLE voucher_redemptions (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id         UUID NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    code_id         UUID NOT NULL UNIQUE REFERENCES voucher_codes (id),
    idempotency_key UUID NOT NULL,
    points_price    INTEGER NOT NULL CHECK (points_price > 0), -- points paid
    redeemed_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    expires_at      TIMESTAMPTZ NOT NULL CHECK (expires_at > redeemed_at),
    UNIQUE (user_id, idempotency_key)
);
