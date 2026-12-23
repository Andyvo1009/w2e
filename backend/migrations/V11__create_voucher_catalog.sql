CREATE TABLE partners (
    id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name       TEXT NOT NULL CHECK (name <> ''),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Users see a campaign while it is active and between starts_at and ends_at.
CREATE TABLE voucher_campaigns (
    id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    partner_id   UUID NOT NULL REFERENCES partners (id),
    title        TEXT NOT NULL CHECK (title <> ''),
    description  TEXT NOT NULL DEFAULT '',
    category     TEXT NOT NULL CHECK (category IN ('coffee', 'food', 'lifestyle')),
    points_price INTEGER NOT NULL CHECK (points_price > 0),
    terms        TEXT NOT NULL,
    valid_days   INTEGER NOT NULL CHECK (valid_days > 0), -- days a code stays usable after redemption
    image_url    TEXT CHECK (image_url LIKE 'https://%'),
    active       BOOLEAN NOT NULL DEFAULT FALSE,
    starts_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    ends_at      TIMESTAMPTZ, -- NULL means no end date
    created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CHECK (ends_at > starts_at)
);

CREATE INDEX voucher_campaigns_partner_id_idx ON voucher_campaigns (partner_id);
CREATE INDEX voucher_campaigns_catalog_idx ON voucher_campaigns (points_price, id) WHERE active;

-- Unique codes from partners. A campaign is in stock while it has an unassigned code.
-- Redemption (#15) sets assigned_at in the transaction that hands the code out.
CREATE TABLE voucher_codes (
    id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    campaign_id UUID NOT NULL REFERENCES voucher_campaigns (id),
    code        TEXT NOT NULL CHECK (code <> ''),
    assigned_at TIMESTAMPTZ,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (campaign_id, code)
);

CREATE INDEX voucher_codes_unassigned_idx ON voucher_codes (campaign_id) WHERE assigned_at IS NULL;
