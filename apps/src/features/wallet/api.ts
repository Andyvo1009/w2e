import { api } from '@/api/client';

import type { TransactionPage, TransactionQuery, WalletBalance } from './dto';

export function fetchBalance(signal?: AbortSignal) {
  return api.get<WalletBalance>('wallet', signal);
}

export function fetchTransactions(query: TransactionQuery, signal?: AbortSignal) {
  return api.get<TransactionPage, TransactionQuery>('wallet/transactions', signal, query);
}
