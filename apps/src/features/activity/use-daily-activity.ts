import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';

import { ApiError, hasAPI } from '@/api/client';
import { allowsStepSharing, fetchHealthConsent } from '@/features/auth/api';
import { onReconnected } from '@/features/auth/session-changes';
import { reportError } from '@/features/crash-reports/reporter';
import { fetchBalance, heldPoints } from '@/features/wallet/api';
import { notifyWalletChanged } from '@/features/wallet/wallet-changes';

import { fetchDashboard, syncSteps } from './api';
import { getDeviceID } from './device-id';
import type { DayTotal } from './dto';
import { connectStepSource, readDailySteps } from './step-source';
import { recentVietnamDays } from './vietnam-days';

export type DailyActivity = {
  steps: number;
  syncedAt: Date;
  source: string | null;
  pointsEarned: number | null;
  // Null when the wallet has not loaded yet.
  balance: number | null;
  // Points on hold; null when earning is not on hold.
  held: number | null;
};

export type DailyActivityState =
  | { status: 'loading' }
  | { status: 'unavailable' }
  // `settings` means connecting opens the system settings instead of a dialog.
  | { status: 'permission'; settings: boolean }
  // The phone's health app must be installed or updated first.
  | { status: 'install' }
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

// Syncs on open, when the app returns to the foreground or reconnects, and on refresh.
export function useDailyActivity(): DailyActivityFeed {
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
        const consent = await fetchHealthConsent(abort.signal);
        if (!allowsStepSharing(consent)) {
          lastActivity.current = null;
          setState({ status: 'consent' });
          return;
        }
        const now = new Date();
        const days = recentVietnamDays(now, syncDays);
        const result = await readDailySteps(days, now);
        if (result.status !== 'ready') {
          setState(result);
          return;
        }
        const deviceID = await getDeviceID();
        let countedElsewhere = false;
        let today: DayTotal | undefined;
        if (result.readings.length > 0) {
          const { days: totals, rejected = [] } = await syncSteps({ source: result.source, deviceID, readings: result.readings }, abort.signal);
          notifyWalletChanged(); // a sync can credit points for any synced day
          countedElsewhere = rejected.some((day) => day.date === days[0] && day.reason === 'counted_for_other_account');
          today = totals.find((total) => total.date === days[0]);
        }
        today ??= await fetchDashboard(abort.signal);
        if (today.steps === null || today.synced_at === null) {
          lastActivity.current = null;
          setState({ status: countedElsewhere ? 'other-account' : 'empty' });
          return;
        }
        // Read the wallet after the sync, which can credit points for any synced day.
        // If only this request fails, keep the new steps and the last known wallet.
        const wallet = await fetchBalance(abort.signal).then(
          (latest) => ({ balance: latest.balance, held: heldPoints(latest) }),
          (error: unknown) => {
            if (abort.signal.aborted) throw error;
            return { balance: lastActivity.current?.balance ?? null, held: lastActivity.current?.held ?? null };
          },
        );
        const activity: DailyActivity = {
          steps: today.steps,
          syncedAt: new Date(today.synced_at),
          source: result.label,
          pointsEarned: today.points,
          ...wallet,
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
        reportError(error, 'step-sync');
        const previous = lastActivity.current;
        setState(previous ? { status: 'ready', activity: previous, stale: true } : { status: 'error' });
      } finally {
        running.current = null;
        if (!abort.signal.aborted) setRefreshing(false);
      }
    })();
    return true;
  }, []);

  useEffect(() => {
    sync();
    const subscription = AppState.addEventListener('change', (next) => {
      if (next === 'active') sync();
    });
    const unsubscribe = onReconnected(() => { sync(); });
    return () => {
      subscription.remove();
      unsubscribe();
      controller.current?.abort();
    };
  }, [sync]);

  // Other tabs can change what is shown here: Cá nhân grants consent and access, a redemption
  // spends points, and an operator can put earning on hold or restore it.
  useFocusEffect(useCallback(() => {
    if (status.current === 'consent' || status.current === 'permission') sync();
    if (status.current !== 'ready' || running.current) return;
    const abort = new AbortController();
    fetchBalance(abort.signal).then((wallet) => {
      if (abort.signal.aborted || running.current || !lastActivity.current) return;
      const activity = { ...lastActivity.current, balance: wallet.balance, held: heldPoints(wallet) };
      lastActivity.current = activity;
      setState((current) => current.status === 'ready' ? { ...current, activity } : current);
    }, () => undefined); // the last known wallet stays
    return () => abort.abort();
  }, [sync]));

  const refresh = useCallback(() => {
    if (sync()) setRefreshing(true);
  }, [sync]);

  const connect = useCallback(async () => {
    setRefreshing(true);
    // A failure leaves access unchanged, and the sync below shows the current state.
    await connectStepSource().catch(() => undefined);
    // Closing the system dialog can start a sync that began before access changed.
    await running.current;
    if (!sync()) setRefreshing(false);
  }, [sync]);
  return { state, refreshing, refresh, connect: () => { void connect(); } };
}
