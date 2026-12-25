export const categories = ['coffee', 'food', 'lifestyle'] as const;
export type Category = (typeof categories)[number];

export type Voucher = {
  id: string;
  partner: string;
  title: string;
  description: string;
  // The API may add categories, so screens need a fallback for ones they don't know.
  category: Category | (string & {});
  points_price: number;
  terms: string;
  // Days a code stays usable after redemption.
  valid_days: number;
  image_url: string | null;
  ends_at: string | null;
  // False when every code has been handed out.
  available: boolean;
  // How many times one user can redeem it over the whole campaign. Null means no limit.
  limit_per_user: number | null;
  // How many times the signed-in user already has. Can exceed a limit that was lowered.
  redeemed_count: number;
  // Null when the voucher only costs points. Otherwise the user must also walk first.
  unlock: Unlock | null;
};

export type Unlock = {
  required_steps: number;
  // The user's accepted steps since the first day.
  steps: number;
  // The campaign's start day in Asia/Ho_Chi_Minh, YYYY-MM-DD.
  first_day: string;
};

export type VoucherQuery = {
  limit: number;
  category: Category | null;
  cursor?: string;
};

export type VoucherPage = {
  vouchers: Voucher[];
  next_cursor: string | null;
};

// A voucher the user redeemed. Only its owner can read it, and it stays readable
// after the campaign ends.
export type OwnedVoucher = {
  id: string;
  voucher: Pick<Voucher, 'id' | 'partner' | 'title' | 'category' | 'terms' | 'image_url'>;
  code: string;
  points_price: number;
  redeemed_at: string;
  expires_at: string;
  status: 'active' | 'expired' | (string & {});
};

export type OwnedVoucherQuery = {
  limit: number;
  cursor?: string;
};

export type OwnedVoucherPage = {
  redemptions: OwnedVoucher[];
  next_cursor: string | null;
};

export type RedemptionRequest = {
  voucher_id: string;
  points_price: number;
  idempotency_key: string;
};

export type Redemption = {
  id: string;
};
