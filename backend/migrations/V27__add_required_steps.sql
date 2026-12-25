-- Accepted steps a user must walk before redeeming a campaign, on top of its price. They
-- count from the campaign's first day in Asia/Ho_Chi_Minh. NULL means no steps are
-- required, which existing campaigns keep.
ALTER TABLE voucher_campaigns
    ADD COLUMN required_steps INTEGER CHECK (required_steps > 0);
