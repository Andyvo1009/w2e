import { api } from '@/api/client';

import type { TransactionPage, WalletBalance } from './dto';

export function fetchBalance(accessToken: string, signal?: AbortSignal) {
  return api.get<WalletBalance>('wallet', { accessToken, signal });
}

export function fetchTransactions(accessToken: string, cursor: string | null, signal?: AbortSignal) {
  return api.get<TransactionPage>('wallet/transactions', { accessToken, signal, query: { cursor } });
}
