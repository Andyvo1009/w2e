import { api } from '@/api/client';

import type { TransactionPage, TransactionQuery, WalletBalance } from './dto';

export function fetchBalance(signal?: AbortSignal) {
  return api.get<WalletBalance>('wallet', signal);
}

// The points on hold, or null when earning is not on hold.
export function heldPoints({ earning_on_hold: onHold, held_points: points }: WalletBalance) {
  return onHold ? points : null;
}

export function fetchTransactions(query: TransactionQuery, signal?: AbortSignal) {
  return api.get<TransactionPage, TransactionQuery>('wallet/transactions', signal, query);
}
