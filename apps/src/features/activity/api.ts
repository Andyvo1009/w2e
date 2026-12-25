import { api } from '@/api/client';

import type { Dashboard, Streak, StepSyncRequest, StepSyncResponse } from './dto';
import type { StepReading, StepSource } from './step-types';

export function syncSteps(
  { source, deviceID, readings }: { source: StepSource; deviceID: string; readings: StepReading[] },
  signal?: AbortSignal,
) {
  return api.post<StepSyncResponse, StepSyncRequest>('health/sync', {
    source,
    device_id: deviceID,
    days: readings.map(({ date, steps, manualSteps, observedAt }) => ({
      date,
      steps,
      manual_steps: manualSteps ?? undefined,
      observed_at: observedAt.toISOString(),
    })),
  }, signal);
}

export function fetchDashboard(signal?: AbortSignal) {
  return api.get<Dashboard>('dashboard', signal);
}

export function fetchStreak(signal?: AbortSignal) {
  return api.get<Streak>('streak', signal);
}
