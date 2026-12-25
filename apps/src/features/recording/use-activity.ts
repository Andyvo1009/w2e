import { useEffect, useState } from 'react';

import { ApiError } from '@/api/client';

import { fetchSavedCopy } from './api';
import { findDeleted, readFinishedRecordings } from './recorder';
import { onRecordingChanged } from './recording-changes';
import { toRecording } from './saved-copies';
import type { Recording } from './types';

export type ActivityState =
  | { status: 'loading' }
  // Whether the phone or the server could not be read.
  | { status: 'error'; source: 'phone' | 'server' }
  | { status: 'missing' }
  | { status: 'ready'; activity: Recording };

// One finished recording. It is loaded from the server, with its route, when it is not on this phone.
export function useActivity(userID: string, id: string) {
  const [state, setState] = useState<ActivityState>({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    const show = (next: ActivityState) => { if (!controller.signal.aborted) setState(next); };
    let copy: Promise<Recording> | null = null;
    const load = async () => {
      let source: 'phone' | 'server' = 'phone';
      try {
        const [activities, deleted] = await Promise.all([readFinishedRecordings(userID), findDeleted(userID)]);
        const activity = activities.find((candidate) => candidate.id === id);
        if (activity) return show({ status: 'ready', activity });
        if (deleted.includes(id)) return show({ status: 'missing' });
        source = 'server';
        copy ??= fetchSavedCopy(id, controller.signal).then(toRecording);
        show({ status: 'ready', activity: await copy });
      } catch (error) {
        const missing = error instanceof ApiError && error.status === 404;
        show(missing ? { status: 'missing' } : { status: 'error', source });
      }
    };
    void load();
    const unsubscribe = onRecordingChanged(() => { void load(); });
    return () => {
      controller.abort();
      unsubscribe();
    };
  }, [userID, id, attempt]);

  return { state, reload: () => setAttempt((count) => count + 1) };
}
