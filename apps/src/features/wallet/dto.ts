export type WalletBalance = {
  balance: number;
};

export type WalletTransaction = {
  id: string;
  // The API may add values, so screens need a fallback for ones they don't know.
  kind: 'credit' | 'debit' | 'adjustment' | (string & {});
  reason: 'daily_award' | 'redemption' | 'adjustment' | (string & {});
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
