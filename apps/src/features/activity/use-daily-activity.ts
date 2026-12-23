import type { ImageProps } from 'expo-image';
import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';

import { ApiError, hasAPI } from '@/api/client';
import { allowsStepSharing, fetchHealthConsent } from '@/features/auth/api';
import { useAuth } from '@/features/auth/session-context';
import { notifyWalletChanged } from '@/features/wallet/wallet-changes';

import { fetchDashboard, fetchWallet, syncSteps } from './api';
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
  pointsEarned: number | null;
  // Null when the wallet has not loaded yet.
  balance: number | null;
  // Rewards arrive with #14.
  nextReward: NextReward | null;
};

export type DailyActivityState =
  | { status: 'loading' }
  | { status: 'unavailable' }
  | { status: 'permission' }
  // The user has not granted, or has withdrawn, consent to share steps.
  | { status: 'consent' }
  | { status: 'error' }
  | { status: 'empty' }
  // Another account already synced today's steps from this device.
  | { status: 'other-account' }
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
  const status = useRef(state.status);
  useEffect(() => { status.current = state.status; }, [state.status]);

  // Returns false when a sync is already running.
  const sync = useCallback(() => {
    if (!hasAPI || running.current) return false;
    const abort = new AbortController();
    controller.current = abort;

    running.current = (async () => {
      try {
        // Check consent before reading anything from the device.
        const consent = await withAccessToken((token) => fetchHealthConsent(token, abort.signal));
        if (!allowsStepSharing(consent)) {
          lastActivity.current = null;
          setState({ status: 'consent' });
          return;
        }
        const now = new Date();
        const days = recentDays(now);
        const result = await readDailySteps(days, now);
        if (result.status !== 'ready') {
          setState({ status: result.status });
          return;
        }
        const deviceID = await getDeviceID();
        let countedElsewhere = false;
        const today = await withAccessToken(async (token) => {
          if (result.readings.length > 0) {
            const { days: totals, rejected = [] } = await syncSteps(token, { source: result.source, deviceID, readings: result.readings }, abort.signal);
            notifyWalletChanged(); // a sync can credit points for any synced day
            countedElsewhere = rejected.some((day) => day.date === days[0] && day.reason === 'counted_for_other_account');
            const synced = totals.find((total) => total.date === days[0]);
            if (synced) return synced;
          }
          return fetchDashboard(token, abort.signal);
        });
        if (today.steps === null || today.synced_at === null) {
          lastActivity.current = null;
          setState({ status: countedElsewhere ? 'other-account' : 'empty' });
          return;
        }
        // Read the wallet after the sync, which can credit points for any synced day.
        // If only this request fails, keep the new steps and the last known balance.
        const balance = await withAccessToken((token) => fetchWallet(token, abort.signal)).then(
          (wallet) => wallet.balance,
          (error: unknown) => {
            if (abort.signal.aborted) throw error;
            return lastActivity.current?.balance ?? null;
          },
        );
        const activity: DailyActivity = {
          steps: today.steps,
          syncedAt: new Date(today.synced_at),
          source: result.label,
          pointsEarned: today.points,
          balance,
          nextReward: null,
        };
        lastActivity.current = activity;
        setState({ status: 'ready', activity, stale: false });
      } catch (error) {
        if (abort.signal.aborted) return;
        // Consent was withdrawn on another device after the check above.
        if (error instanceof ApiError && error.status === 403 && error.code === 'consent_required') {
          lastActivity.current = null;
          setState({ status: 'consent' });
          return;
        }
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

  // Granting consent happens on the Cá nhân tab, so sync again when the user comes back.
  useFocusEffect(useCallback(() => {
    if (status.current === 'consent') sync();
  }, [sync]));

  const refresh = useCallback(() => {
    if (sync()) setRefreshing(true);
  }, [sync]);
  return { state, refreshing, refresh, connect: refresh };
}
