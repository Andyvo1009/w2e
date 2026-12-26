import { useFocusEffect } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { AppState } from 'react-native';

import { hasAPI } from '@/api/client';
import { fetchDashboard } from '@/features/activity/api';
import { onReconnected } from '@/features/auth/session-changes';

import { fetchBalance, fetchTransactions, heldPoints } from './api';
import type { TransactionPage, WalletTransaction } from './dto';
import { onWalletChanged } from './wallet-changes';

export type Wallet = {
  balance: number;
  // Points earned today; null before the first award of the day, or when it could not be loaded.
  today: number | null;
  // Points on hold; null when nothing is on hold.
  held: number | null;
  // Points that a recent review did not add.
  rejected: number;
  transactions: WalletTransaction[];
  // Null when the oldest transaction has loaded.
  cursor: string | null;
};

export type WalletState =
  | { status: 'loading' }
  | { status: 'unavailable' }
  | { status: 'error' }
  // `stale` means the last refresh failed and `wallet` holds the previous result.
  | { status: 'ready'; wallet: Wallet; stale: boolean };

export type WalletFeed = {
  state: WalletState;
  refreshing: boolean;
  refresh: () => void;
  more: 'idle' | 'loading' | 'error';
  loadMore: () => void;
};

// Puts the newest page in front of the history that is already loaded, so a refresh
// keeps the reader's place. Starts over when there is a gap between the two.
function mergeNewest(latest: Pick<Wallet, 'balance' | 'today' | 'held' | 'rejected'>, page: TransactionPage, current: Wallet | null): Wallet {
  const oldest = page.transactions.at(-1);
  const overlap = current?.transactions.findIndex(({ id }) => id === oldest?.id) ?? -1;
  if (!current || overlap === -1) return { ...latest, transactions: page.transactions, cursor: page.next_cursor };
  return {
    ...latest,
    transactions: [...page.transactions, ...current.transactions.slice(overlap + 1)],
    cursor: current.cursor,
  };
}

// Loads while the screen is focused: on focus, when the app returns to the
// foreground or reconnects, on refresh and after an action changes the wallet.
export function useWallet(): WalletFeed {
  const [state, setState] = useState<WalletState>(() => hasAPI ? { status: 'loading' } : { status: 'unavailable' });
  const [refreshing, setRefreshing] = useState(false);
  const [more, setMore] = useState<WalletFeed['more']>('idle');
  const wallet = useRef<Wallet | null>(null);
  // The running request. A newer load replaces it, so an older response never wins.
  const controller = useRef<AbortController | null>(null);

  const load = useCallback(async () => {
    if (!hasAPI) return;
    controller.current?.abort();
    const abort = new AbortController();
    controller.current = abort;
    setMore('idle');
    try {
      const [latest, page, today] = await Promise.all([
        fetchBalance(abort.signal),
        fetchTransactions({ cursor: null }, abort.signal),
        // The wallet is still useful without today's points.
        fetchDashboard(abort.signal).then(({ points }) => points, () => null),
      ]);
      if (abort.signal.aborted) return;
      wallet.current = mergeNewest({ balance: latest.balance, held: heldPoints(latest), rejected: latest.rejected_points ?? 0, today }, page, wallet.current);
      setState({ status: 'ready', wallet: wallet.current, stale: false });
    } catch {
      if (abort.signal.aborted) return;
      setState(wallet.current ? { status: 'ready', wallet: wallet.current, stale: true } : { status: 'error' });
    } finally {
      if (controller.current === abort) {
        controller.current = null;
        setRefreshing(false);
      }
    }
  }, []);

  const loadMore = useCallback(async () => {
    const cursor = wallet.current?.cursor;
    if (!cursor || controller.current) return;
    const abort = new AbortController();
    controller.current = abort;
    setMore('loading');
    try {
      const page = await fetchTransactions({ cursor }, abort.signal);
      if (abort.signal.aborted || !wallet.current) return;
      const next: Wallet = {
        ...wallet.current,
        transactions: [...wallet.current.transactions, ...page.transactions],
        cursor: page.next_cursor,
      };
      wallet.current = next;
      setState((current) => current.status === 'ready' ? { ...current, wallet: next } : current);
      setMore('idle');
    } catch {
      if (!abort.signal.aborted) setMore('error');
    } finally {
      if (controller.current === abort) controller.current = null;
    }
  }, []);

  useFocusEffect(useCallback(() => {
    void load();
    const appState = AppState.addEventListener('change', (next) => {
      if (next === 'active') void load();
    });
    const unsubscribe = onWalletChanged(() => { void load(); });
    const stopWaiting = onReconnected(() => { void load(); });
    return () => {
      appState.remove();
      unsubscribe();
      stopWaiting();
      controller.current?.abort();
      controller.current = null;
      setRefreshing(false);
      setMore('idle');
    };
  }, [load]));

  const refresh = useCallback(() => {
    setRefreshing(true);
    void load();
  }, [load]);
  return { state, refreshing, refresh, more, loadMore: () => { void loadMore(); } };
}
