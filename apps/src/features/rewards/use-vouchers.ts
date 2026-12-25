import { useFocusEffect } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { AppState } from 'react-native';

import { hasAPI } from '@/api/client';
import { useAuth } from '@/features/auth/session-context';
import { fetchBalance } from '@/features/wallet/api';

import { fetchVouchers } from './api';
import type { Category, Voucher } from './dto';

type Catalog = { vouchers: Voucher[]; cursor: string | null };

export type CatalogState =
  | { status: 'loading' }
  | { status: 'unavailable' }
  | { status: 'error' }
  // `stale` means the last refresh failed and `catalog` holds the previous result.
  | { status: 'ready'; catalog: Catalog; stale: boolean };

const pageSize = 20;
const maxPageSize = 50;

// Loads on focus, when the app returns to the foreground, on refresh and when the
// category changes.
export function useVouchers() {
  const { withAccessToken } = useAuth();
  const [state, setState] = useState<CatalogState>(() => hasAPI ? { status: 'loading' } : { status: 'unavailable' });
  const [category, setCategory] = useState<Category | null>(null);
  const [balance, setBalance] = useState<number | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [more, setMore] = useState<'idle' | 'loading' | 'error'>('idle');
  const selected = useRef<Category | null>(null);
  const catalog = useRef<Catalog | null>(null);
  // The running request. A newer load replaces it, so an older response never wins.
  const controller = useRef<AbortController | null>(null);

  const load = useCallback(async () => {
    if (!hasAPI) return;
    controller.current?.abort();
    const abort = new AbortController();
    controller.current = abort;
    setMore('idle');
    // Ask for as many as are on screen, so coming back from a voucher keeps the place.
    const limit = Math.min(maxPageSize, Math.max(pageSize, catalog.current?.vouchers.length ?? 0));
    try {
      const [page, wallet] = await Promise.all([
        withAccessToken((token) => fetchVouchers(token, { category: selected.current, limit, signal: abort.signal })),
        // The catalog is still useful without the balance.
        withAccessToken((token) => fetchBalance(token, abort.signal)).catch(() => null),
      ]);
      if (abort.signal.aborted) return;
      catalog.current = { vouchers: page.vouchers, cursor: page.next_cursor };
      setState({ status: 'ready', catalog: catalog.current, stale: false });
      if (wallet) setBalance(wallet.balance);
    } catch {
      if (abort.signal.aborted) return;
      setState(catalog.current ? { status: 'ready', catalog: catalog.current, stale: true } : { status: 'error' });
    } finally {
      if (controller.current === abort) {
        controller.current = null;
        setRefreshing(false);
      }
    }
  }, [withAccessToken]);

  const loadMore = useCallback(async () => {
    const cursor = catalog.current?.cursor;
    if (!cursor || controller.current) return;
    const abort = new AbortController();
    controller.current = abort;
    setMore('loading');
    try {
      const page = await withAccessToken((token) =>
        fetchVouchers(token, { category: selected.current, cursor, limit: pageSize, signal: abort.signal }));
      if (abort.signal.aborted || !catalog.current) return;
      const next = { vouchers: [...catalog.current.vouchers, ...page.vouchers], cursor: page.next_cursor };
      catalog.current = next;
      setState((current) => current.status === 'ready' ? { ...current, catalog: next } : current);
      setMore('idle');
    } catch {
      if (!abort.signal.aborted) setMore('error');
    } finally {
      if (controller.current === abort) controller.current = null;
    }
  }, [withAccessToken]);

  useFocusEffect(useCallback(() => {
    void load();
    const subscription = AppState.addEventListener('change', (next) => {
      if (next === 'active') void load();
    });
    return () => {
      subscription.remove();
      controller.current?.abort();
      controller.current = null;
      setRefreshing(false);
      setMore('idle');
    };
  }, [load]));

  const choose = useCallback((next: Category | null) => {
    if (next === selected.current) return;
    selected.current = next;
    catalog.current = null;
    setCategory(next);
    if (hasAPI) setState({ status: 'loading' });
    void load();
  }, [load]);

  const refresh = useCallback(() => {
    setRefreshing(true);
    void load();
  }, [load]);

  return { state, category, choose, balance, refreshing, refresh, more, loadMore: () => { void loadMore(); } };
}
