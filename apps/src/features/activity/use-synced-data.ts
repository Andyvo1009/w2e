import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';

import { hasAPI } from '@/api/client';
import { onReconnected } from '@/features/auth/session-changes';
import { onWalletChanged } from '@/features/wallet/wallet-changes';

export type SyncedState<T> =
  | { status: 'loading' }
  | { status: 'unavailable' }
  | { status: 'error' }
  // `stale` means the last refresh failed and `data` holds the previous result.
  | { status: 'ready'; data: T; stale: boolean };

// Data that a step sync can change. Loads when it is first shown, when the screen is focused again, when the app returns to the
// foreground or reconnects, on refresh and after a step sync. `fetchData` must not change.
export function useSyncedData<T extends object>(fetchData: (signal: AbortSignal) => Promise<T>) {
  const [state, setState] = useState<SyncedState<T>>(() => hasAPI ? { status: 'loading' } : { status: 'unavailable' });
  const [refreshing, setRefreshing] = useState(false);
  const data = useRef<T | null>(null);
  // The running request. A newer load replaces it, so an older response never wins.
  const controller = useRef<AbortController | null>(null);

  const load = useCallback(() => {
    if (!hasAPI) return;
    controller.current?.abort();
    const abort = new AbortController();
    controller.current = abort;
    fetchData(abort.signal).then((latest) => {
      if (abort.signal.aborted) return;
      data.current = latest;
      setState({ status: 'ready', data: latest, stale: false });
    }, () => {
      if (abort.signal.aborted) return;
      setState(data.current ? { status: 'ready', data: data.current, stale: true } : { status: 'error' });
    }).finally(() => {
      if (controller.current !== abort) return;
      controller.current = null;
      setRefreshing(false);
    });
  }, [fetchData]);

  useEffect(() => {
    load();
    const appState = AppState.addEventListener('change', (next) => {
      if (next === 'active') load();
    });
    const unsubscribe = onWalletChanged(load); // a step sync announces itself here
    const stopWaiting = onReconnected(load);
    return () => {
      appState.remove();
      unsubscribe();
      stopWaiting();
      controller.current?.abort();
      controller.current = null;
    };
  }, [load]);

  // Coming back to the screen. The router does not report focus for the first screen after a
  // sign-in, so the first load cannot wait for this.
  useFocusEffect(useCallback(() => {
    if (!controller.current) load();
  }, [load]));

  const refresh = useCallback(() => {
    setRefreshing(true);
    load();
  }, [load]);
  return { state, refreshing, refresh };
}
