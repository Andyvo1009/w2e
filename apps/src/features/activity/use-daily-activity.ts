import type { ImageProps } from 'expo-image';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';

import { hasAPI } from '@/api/client';
import { useAuth } from '@/features/auth/session-context';

import { fetchDashboard, syncSteps } from './api';
import { getDeviceID } from './device-id';
import { readDailySteps } from './step-source';

export type NextReward = {
  title: string;
  partner: string;
  cost: number;
  image: ImageProps['source'];
};

export type DailyActivity = {
  steps: number;
  syncedAt: Date;
  source: string | null;
  // Points, wallet and rewards arrive with #11, #12 and #14.
  pointsEarned: number | null;
  balance: number | null;
  nextReward: NextReward | null;
};

export type DailyActivityState =
  | { status: 'loading' }
  | { status: 'unavailable' }
  | { status: 'permission' }
  | { status: 'error' }
  | { status: 'empty' }
  // `stale` means the last sync failed and `activity` holds the previous result.
  | { status: 'ready'; activity: DailyActivity; stale: boolean };

export type DailyActivityFeed = {
  state: DailyActivityState;
  refreshing: boolean;
  refresh: () => void;
  connect: () => void;
};

// The API accepts today and the 7 days before it.
const syncDays = 8;
const vietnamOffset = 7 * 60 * 60 * 1000;

function recentDays(now: Date) {
  return Array.from({ length: syncDays }, (_, index) =>
    new Date(now.getTime() + vietnamOffset - index * 24 * 60 * 60 * 1000).toISOString().slice(0, 10));
}

// Syncs on open, when the app returns to the foreground and on refresh.
export function useDailyActivity(): DailyActivityFeed {
  const { withAccessToken } = useAuth();
  const [state, setState] = useState<DailyActivityState>(() => hasAPI ? { status: 'loading' } : { status: 'unavailable' });
  const [refreshing, setRefreshing] = useState(false);
  const running = useRef<Promise<void> | null>(null);
  const controller = useRef<AbortController | null>(null);
  const lastActivity = useRef<DailyActivity | null>(null);

  // Returns false when a sync is already running.
  const sync = useCallback(() => {
    if (!hasAPI || running.current) return false;
    const abort = new AbortController();
    controller.current = abort;

    running.current = (async () => {
      try {
        const now = new Date();
        const days = recentDays(now);
        const result = await readDailySteps(days, now);
        if (result.status !== 'ready') {
          setState({ status: result.status });
          return;
        }
        const deviceID = await getDeviceID();
        const today = await withAccessToken(async (token) => {
          if (result.readings.length > 0) {
            const { days: totals } = await syncSteps(token, { source: result.source, deviceID, readings: result.readings }, abort.signal);
            const synced = totals.find((total) => total.date === days[0]);
            if (synced) return synced;
          }
          return fetchDashboard(token, abort.signal);
        });
        if (today.steps === null || today.synced_at === null) {
          lastActivity.current = null;
          setState({ status: 'empty' });
          return;
        }
        const activity: DailyActivity = {
          steps: today.steps,
          syncedAt: new Date(today.synced_at),
          source: result.label,
          pointsEarned: null,
          balance: null,
          nextReward: null,
        };
        lastActivity.current = activity;
        setState({ status: 'ready', activity, stale: false });
      } catch {
        if (abort.signal.aborted) return;
        const previous = lastActivity.current;
        setState(previous ? { status: 'ready', activity: previous, stale: true } : { status: 'error' });
      } finally {
        running.current = null;
        if (!abort.signal.aborted) setRefreshing(false);
      }
    })();
    return true;
  }, [withAccessToken]);

  useEffect(() => {
    sync();
    const subscription = AppState.addEventListener('change', (next) => {
      if (next === 'active') sync();
    });
    return () => {
      subscription.remove();
      controller.current?.abort();
    };
  }, [sync]);

  const refresh = useCallback(() => {
    if (sync()) setRefreshing(true);
  }, [sync]);
  return { state, refreshing, refresh, connect: refresh };
}
