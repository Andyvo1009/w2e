import { apiRequest } from '@/api/client';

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

export type TransactionPage = {
  transactions: WalletTransaction[];
  next_cursor: string | null;
};

export function fetchBalance(accessToken: string, signal?: AbortSignal) {
  return apiRequest<{ balance: number }>('wallet', { accessToken, signal });
}

export function fetchTransactions(accessToken: string, cursor: string | null, signal?: AbortSignal) {
  const query = cursor === null ? '' : `?cursor=${encodeURIComponent(cursor)}`;
  return apiRequest<TransactionPage>(`wallet/transactions${query}`, { accessToken, signal });
}
