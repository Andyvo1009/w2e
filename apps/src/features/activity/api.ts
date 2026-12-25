import { apiRequest } from '@/api/client';

import type { DayTotal, StepSyncRequest, StepSyncResponse } from './dto';
import type { StepReading, StepSource } from './step-types';

export function syncSteps(
  accessToken: string,
  { source, deviceID, readings }: { source: StepSource; deviceID: string; readings: StepReading[] },
  signal?: AbortSignal,
) {
  return apiRequest<StepSyncResponse>('health/sync', {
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
    } satisfies StepSyncRequest,
  });
}

export function fetchDashboard(accessToken: string, signal?: AbortSignal) {
  return apiRequest<DayTotal>('dashboard', { accessToken, signal });
}
