import { useEffect, useState } from 'react';
import { AppState } from 'react-native';

import { useAuth } from '@/features/auth/session-context';

import { checkRecordingAccess, readActiveRecording } from './recorder';
import { onRecordingChanged } from './recording-changes';
import type { Recording } from './types';

export type ActiveRecordingState =
  | { status: 'loading' }
  | { status: 'error' }
  | { status: 'ready'; recording: Recording | null };

// Follows the recording that is running or paused, including changes made in the background.
export function useActiveRecording() {
  const { session } = useAuth();
  const userID = session?.user.id;
  const [state, setState] = useState<ActiveRecordingState>({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!userID) return;
    let current = true;
    const load = async () => {
      try {
        const recording = await readActiveRecording(userID);
        if (current) setState({ status: 'ready', recording });
      } catch {
        if (current) setState({ status: 'error' });
      }
    };
    // Location can be turned off in settings while the app is closed or in the background.
    const checkAccess = () => { checkRecordingAccess().catch(() => undefined); };
    void load();
    checkAccess();
    const unsubscribe = onRecordingChanged(() => { void load(); });
    const subscription = AppState.addEventListener('change', (next) => {
      if (next === 'active') checkAccess();
    });
    return () => {
      current = false;
      unsubscribe();
      subscription.remove();
    };
  }, [userID, attempt]);

  return { state, reload: () => setAttempt((count) => count + 1) };
}
