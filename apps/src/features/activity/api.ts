import { apiRequest } from '@/api/client';

import type { StepReading, StepSource } from './step-source';

export type DayTotal = {
  date: string;
  steps: number | null;
  // Points awarded for the day; null before its first award.
  points: number | null;
  synced_at: string | null;
};

// A day the API did not save. The other days in the sync still count.
export type RejectedDay = {
  date: string;
  // `counted_for_other_account`: this device already synced the day for another account.
  // `impossible_volume`: the total is over the daily limit.
  reason: string;
};

export function syncSteps(
  accessToken: string,
  { source, deviceID, readings }: { source: StepSource; deviceID: string; readings: StepReading[] },
  signal?: AbortSignal,
) {
  return apiRequest<{ days: DayTotal[]; rejected?: RejectedDay[] }>('health/sync', {
    method: 'POST',
    accessToken,
    signal,
    body: {
      source,
      device_id: deviceID,
      days: readings.map(({ date, steps, manualSteps, observedAt }) => ({
        date,
        steps,
        manual_steps: manualSteps ?? undefined,
        observed_at: observedAt.toISOString(),
      })),
    },
  });
}

export function fetchDashboard(accessToken: string, signal?: AbortSignal) {
  return apiRequest<DayTotal>('dashboard', { accessToken, signal });
}

export function fetchWallet(accessToken: string, signal?: AbortSignal) {
  return apiRequest<{ balance: number }>('wallet', { accessToken, signal });
}
