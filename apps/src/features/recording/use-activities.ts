import { useEffect, useState } from 'react';

import { readFinishedRecordings } from './recorder';
import { onRecordingChanged } from './recording-changes';
import type { Recording } from './types';

export type ActivitiesState =
  | { status: 'loading' }
  | { status: 'error' }
  | { status: 'ready'; activities: Recording[] };

// The user's finished recordings on this phone, newest first.
export function useActivities(userID: string) {
  const [state, setState] = useState<ActivitiesState>({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let current = true;
    const load = async () => {
      try {
        const activities = await readFinishedRecordings(userID);
        if (current) setState({ status: 'ready', activities });
      } catch {
        if (current) setState({ status: 'error' });
      }
    };
    void load();
    const unsubscribe = onRecordingChanged(() => { void load(); });
    return () => {
      current = false;
      unsubscribe();
    };
  }, [userID, attempt]);

  return { state, reload: () => setAttempt((count) => count + 1) };
}
