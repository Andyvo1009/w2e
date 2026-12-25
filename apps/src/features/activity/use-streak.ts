import { useFocusEffect } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { AppState } from 'react-native';

import { hasAPI } from '@/api/client';
import { onReconnected } from '@/features/auth/session-changes';
import { onWalletChanged } from '@/features/wallet/wallet-changes';

import { fetchStreak } from './api';
import type { Streak } from './dto';

export type StreakState =
  | { status: 'loading' }
  | { status: 'unavailable' }
  | { status: 'error' }
  // `stale` means the last refresh failed and `streak` holds the previous result.
  | { status: 'ready'; streak: Streak; stale: boolean };

// Loads while the screen is focused: on focus, when the app returns to the foreground or
// reconnects, on refresh and after a step sync.
export function useStreak() {
  const [state, setState] = useState<StreakState>(() => hasAPI ? { status: 'loading' } : { status: 'unavailable' });
  const [refreshing, setRefreshing] = useState(false);
  const streak = useRef<Streak | null>(null);
  // The running request. A newer load replaces it, so an older response never wins.
  const controller = useRef<AbortController | null>(null);

  const load = useCallback(async () => {
    if (!hasAPI) return;
    controller.current?.abort();
    const abort = new AbortController();
    controller.current = abort;
    try {
      const latest = await fetchStreak(abort.signal);
      if (abort.signal.aborted) return;
      streak.current = latest;
      setState({ status: 'ready', streak: latest, stale: false });
    } catch {
      if (abort.signal.aborted) return;
      setState(streak.current ? { status: 'ready', streak: streak.current, stale: true } : { status: 'error' });
    } finally {
      if (controller.current === abort) {
        controller.current = null;
        setRefreshing(false);
      }
    }
  }, []);

  useFocusEffect(useCallback(() => {
    void load();
    const appState = AppState.addEventListener('change', (next) => {
      if (next === 'active') void load();
    });
    const unsubscribe = onWalletChanged(() => { void load(); }); // a step sync announces itself here
    const stopWaiting = onReconnected(() => { void load(); });
    return () => {
      appState.remove();
      unsubscribe();
      stopWaiting();
      controller.current?.abort();
      controller.current = null;
      setRefreshing(false);
    };
  }, [load]));

  const refresh = useCallback(() => {
    setRefreshing(true);
    void load();
  }, [load]);
  return { state, refreshing, refresh };
}
