import type { RecordingKind } from './types';

export type LockScreenContent = {
  recordingID: string;
  kind: RecordingKind;
  state: 'recording' | 'weak' | 'paused';
  // For example "Đang ghi buổi đi bộ".
  title: string;
  // When a clock that was never paused would have started, so the system can run it. Null while paused.
  timerStart: number | null;
  elapsed: string;
  spokenElapsed: string;
  distance: string;
  // The next whole kilometer, and how many tenths of the way there are done.
  next: { label: string; tenths: number };
  // Null when the distance is too short to tell.
  pace: string | null;
  spokenPace: string;
  weakSignal: string;
  // When the signal counts as weak unless a new update arrives. Null when nothing is expected.
  weakAt: number | null;
};

// Nothing to show on web. See the versions for iOS and Android, which may throw: lock-screen.ts ignores that.
export async function showOnLockScreen(content: LockScreenContent): Promise<void> {
  void content;
}

export async function clearLockScreen(): Promise<void> {}
