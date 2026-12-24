import { readSampleSteps } from './sample-steps';
import type { StepSourceResult } from './step-types';

// Web has no step source. iOS and Android use step-source.ios.ts and
// step-source.android.ts, which export the same functions.

// Reads each day's total. `days` is newest first, in Asia/Ho_Chi_Minh.
export async function readDailySteps(days: string[], now: Date): Promise<StepSourceResult> {
  return readSampleSteps(days, now);
}

// Asks for access, or opens the place where the user can give it.
export async function connectStepSource(): Promise<void> {}
