import { Platform } from 'react-native';

export type StepSource = 'healthkit' | 'health_connect';

export type StepReading = {
  date: string; // YYYY-MM-DD in Asia/Ho_Chi_Minh
  steps: number;
  // The part of `steps` the source marks as typed in by hand; null when it does not say.
  // The API never awards points for these.
  manualSteps: number | null;
  observedAt: Date;
};

export type StepSourceResult =
  | { status: 'unavailable' }
  | { status: 'permission' }
  | { status: 'ready'; source: StepSource; label: string | null; readings: StepReading[] };

// Placeholder until HealthKit (#7) and Health Connect (#8) can read real steps.
// Development builds send generated totals so the sync can be tried end to end;
// release builds read nothing. Leave a day out when the source has no data for it:
// sending 0 would replace a real total.
export async function readDailySteps(days: string[], now: Date): Promise<StepSourceResult> {
  if (!__DEV__) return { status: 'unavailable' };

  const today = days[0];
  const vietnamMinutes = Math.floor((now.getTime() / 60_000 + 7 * 60) % (24 * 60));
  return {
    status: 'ready',
    source: Platform.OS === 'android' ? 'health_connect' : 'healthkit',
    label: null,
    readings: days.map((date) => ({
      date,
      steps: date === today ? Math.min(12_000, vietnamMinutes * 6) : sampleTotal(date),
      manualSteps: null,
      observedAt: now,
    })),
  };
}

function sampleTotal(date: string) {
  const day = Number(date.slice(-2));
  return 3_000 + ((day * 2_654) % 8_000);
}
