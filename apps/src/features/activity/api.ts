import { apiRequest } from '@/api/client';

import type { StepReading, StepSource } from './step-source';

export type DayTotal = {
  date: string;
  steps: number | null;
  // Points awarded for the day; null before its first award.
  points: number | null;
  synced_at: string | null;
};

export function syncSteps(
  accessToken: string,
  { source, deviceID, readings }: { source: StepSource; deviceID: string; readings: StepReading[] },
  signal?: AbortSignal,
) {
  return apiRequest<{ days: DayTotal[] }>('health/sync', {
    method: 'POST',
    accessToken,
    signal,
    body: {
      source,
      device_id: deviceID,
      days: readings.map(({ date, steps, observedAt }) => ({ date, steps, observed_at: observedAt.toISOString() })),
    },
  });
}

export function fetchDashboard(accessToken: string, signal?: AbortSignal) {
  return apiRequest<DayTotal>('dashboard', { accessToken, signal });
}

export function fetchWallet(accessToken: string, signal?: AbortSignal) {
  return apiRequest<{ balance: number }>('wallet', { accessToken, signal });
}
