export type WalletBalance = {
  balance: number;
  // True while some or all new points wait for a review.
  earning_on_hold: boolean;
  // Awarded points missing from the balance because of the review.
  held_points: number;
  // Points that a recent review did not add. Servers from before the review leave it out.
  rejected_points?: number;
};

export type WalletTransaction = {
  id: string;
  // The API may add values, so screens need a fallback for ones they don't know.
  kind: 'credit' | 'debit' | 'adjustment' | (string & {});
  reason: 'daily_award' | 'challenge' | 'redemption' | 'adjustment' | (string & {});
  status: 'completed' | (string & {});
  // Negative when points leave the wallet.
  amount: number;
  balance_after: number;
  // Earning day of a daily award, YYYY-MM-DD in Asia/Ho_Chi_Minh.
  day: string | null;
  created_at: string;
};

export type TransactionQuery = {
  // From the previous page; null reads the newest one.
  cursor: string | null;
};

export type TransactionPage = {
  transactions: WalletTransaction[];
  next_cursor: string | null;
};
