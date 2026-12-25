import { apiRequest } from '@/api/client';

import type { TransactionPage, WalletBalance } from './dto';

export function fetchBalance(accessToken: string, signal?: AbortSignal) {
  return apiRequest<WalletBalance>('wallet', { accessToken, signal });
}

export function fetchTransactions(accessToken: string, cursor: string | null, signal?: AbortSignal) {
  const query = cursor === null ? '' : `?cursor=${encodeURIComponent(cursor)}`;
  return apiRequest<TransactionPage>(`wallet/transactions${query}`, { accessToken, signal });
}
