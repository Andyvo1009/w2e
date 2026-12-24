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
  // `settings` means the system no longer shows its dialog, so connecting opens settings.
  | { status: 'permission'; settings: boolean }
  // The phone's health app must be installed or updated first.
  | { status: 'install' }
  | { status: 'ready'; source: StepSource; label: string | null; readings: StepReading[] };

// Combines daily totals with their manual part. Days without a total are left out:
// sending 0 for them would replace a real total from an earlier sync.
export function toReadings(days: string[], totals: Map<string, number>, manual: Map<string, number>, observedAt: Date): StepReading[] {
  return days.flatMap((date) => {
    const total = totals.get(date);
    if (total === undefined) return [];
    const steps = Math.round(total);
    // The source merges overlapping records in the total but not in the manual part.
    const manualSteps = Math.min(steps, Math.round(manual.get(date) ?? 0));
    return [{ date, steps, manualSteps, observedAt }];
  });
}
