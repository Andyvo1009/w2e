import { useEffect } from 'react';
import { AppState } from 'react-native';

import { onReconnected } from '@/features/auth/session-changes';
import { reportError } from '@/features/crash-reports/reporter';

import { onSyncRequested } from './recording-changes';
import { syncRecordings } from './sync';

// Sends finished recordings and deletions in the background: after signing in, when the app returns to
// the foreground or reconnects, and when a recording is finished or deleted. What fails waits for the
// next of these.
export function useRecordingSync(userID: string | null) {
  useEffect(() => {
    if (userID === null) return;
    const controller = new AbortController();
    let running = false;
    let again = false;
    const sync = async () => {
      again = true;
      if (running) return;
      running = true;
      while (again && !controller.signal.aborted) {
        again = false;
        await syncRecordings(userID, controller.signal).catch((error: unknown) => reportError(error, 'recording-sync'));
      }
      running = false;
    };
    void sync();
    const unsubscribe = onSyncRequested(() => { void sync(); });
    const unsubscribeReconnected = onReconnected(() => { void sync(); });
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') void sync();
    });
    return () => {
      controller.abort();
      unsubscribe();
      unsubscribeReconnected();
      subscription.remove();
    };
  }, [userID]);
}
