import { useFocusEffect } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { AppState } from 'react-native';

import { hasAPI } from '@/api/client';
import { useAuth } from '@/features/auth/session-context';

import { fetchMyVouchers } from './api';
import type { OwnedVoucher } from './dto';

type List = { vouchers: OwnedVoucher[]; cursor: string | null };

export type MyVouchersState =
  | { status: 'loading' }
  | { status: 'unavailable' }
  | { status: 'error' }
  // `stale` means the last refresh failed and `list` holds the previous result.
  | { status: 'ready'; list: List; stale: boolean };

const pageSize = 20;
const maxPageSize = 50;

// Loads on focus, when the app returns to the foreground and on refresh.
export function useMyVouchers() {
  const { withAccessToken } = useAuth();
  const [state, setState] = useState<MyVouchersState>(() => hasAPI ? { status: 'loading' } : { status: 'unavailable' });
  const [refreshing, setRefreshing] = useState(false);
  const [more, setMore] = useState<'idle' | 'loading' | 'error'>('idle');
  const list = useRef<List | null>(null);
  // The running request. A newer load replaces it, so an older response never wins.
  const controller = useRef<AbortController | null>(null);

  const load = useCallback(async () => {
    if (!hasAPI) return;
    controller.current?.abort();
    const abort = new AbortController();
    controller.current = abort;
    setMore('idle');
    // Ask for as many as are on screen, so coming back from a voucher keeps the place.
    const limit = Math.min(maxPageSize, Math.max(pageSize, list.current?.vouchers.length ?? 0));
    try {
      const page = await withAccessToken((token) => fetchMyVouchers(token, { limit, signal: abort.signal }));
      if (abort.signal.aborted) return;
      list.current = { vouchers: page.redemptions, cursor: page.next_cursor };
      setState({ status: 'ready', list: list.current, stale: false });
    } catch {
      if (abort.signal.aborted) return;
      setState(list.current ? { status: 'ready', list: list.current, stale: true } : { status: 'error' });
    } finally {
      if (controller.current === abort) {
        controller.current = null;
        setRefreshing(false);
      }
    }
  }, [withAccessToken]);

  const loadMore = useCallback(async () => {
    const cursor = list.current?.cursor;
    if (!cursor || controller.current) return;
    const abort = new AbortController();
    controller.current = abort;
    setMore('loading');
    try {
      const page = await withAccessToken((token) => fetchMyVouchers(token, { cursor, limit: pageSize, signal: abort.signal }));
      if (abort.signal.aborted || !list.current) return;
      const next = { vouchers: [...list.current.vouchers, ...page.redemptions], cursor: page.next_cursor };
      list.current = next;
      setState((current) => current.status === 'ready' ? { ...current, list: next } : current);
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

  const refresh = useCallback(() => {
    setRefreshing(true);
    void load();
  }, [load]);

  return { state, refreshing, refresh, more, loadMore: () => { void loadMore(); } };
}
