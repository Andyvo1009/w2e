import Constants from 'expo-constants';
import { Platform } from 'react-native';

import type { StepSourceResult } from './step-types';

// Expo Go has no HealthKit or Health Connect module.
export const isExpoGo = Constants.appOwnership === 'expo';

// Generated totals, so the sync can be tried in Expo Go and in the web preview.
// Release builds never use them.
export function readSampleSteps(days: string[], now: Date): StepSourceResult {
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
