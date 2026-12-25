-- How many times one user can redeem a campaign, over its whole life. NULL means no
-- limit, which existing campaigns keep.
ALTER TABLE voucher_campaigns
    ADD COLUMN limit_per_user INTEGER CHECK (limit_per_user > 0);
