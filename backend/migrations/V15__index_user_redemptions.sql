-- My Vouchers lists a user's redemptions newest first.
CREATE INDEX voucher_redemptions_user_id_idx ON voucher_redemptions (user_id, redeemed_at DESC, id DESC);
