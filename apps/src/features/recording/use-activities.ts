import { useEffect, useMemo, useState } from 'react';

import { fetchSavedCopies } from './api';
import { findDeleted, readFinishedRecordings } from './recorder';
import { onRecordingChanged } from './recording-changes';
import { toRecording } from './saved-copies';
import type { Recording } from './types';

type OnPhone = { status: 'loading' } | { status: 'error' } | { status: 'ready'; activities: Recording[]; deleted: string[] };

export type ActivitiesState =
  | { status: 'loading' }
  | { status: 'error' }
  // Saved is how far the recordings that are only on the server have loaded.
  | { status: 'ready'; activities: Recording[]; saved: 'loading' | 'error' | 'ready' };

type SavedCopies = { status: 'loading' | 'error' | 'ready'; copies: Recording[] };
const noCopies: SavedCopies = { status: 'loading', copies: [] };

// The user's finished recordings, on this phone and saved on the server, newest first.
export function useActivities(userID: string) {
  const [onPhone, setOnPhone] = useState<OnPhone>({ status: 'loading' });
  const [saved, setSaved] = useState(noCopies);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let current = true;
    const load = async () => {
      try {
        const [activities, deleted] = await Promise.all([readFinishedRecordings(userID), findDeleted(userID)]);
        if (current) setOnPhone({ status: 'ready', activities, deleted });
      } catch {
        if (current) setOnPhone({ status: 'error' });
      }
    };
    void load();
    const unsubscribe = onRecordingChanged(() => { void load(); });
    return () => {
      current = false;
      unsubscribe();
    };
  }, [userID, attempt]);

  useEffect(() => {
    const controller = new AbortController();
    const load = async () => {
      let copies: Recording[] = [];
      let cursor: string | null = null;
      try {
        do {
          const page = await fetchSavedCopies(cursor, controller.signal);
          copies = [...copies, ...page.recordings.map(toRecording)];
          cursor = page.next_cursor;
          if (!controller.signal.aborted) setSaved({ status: cursor === null ? 'ready' : 'loading', copies });
        } while (cursor !== null && !controller.signal.aborted);
      } catch {
        if (!controller.signal.aborted) setSaved({ status: 'error', copies });
      }
    };
    void load();
    return () => controller.abort();
  }, [userID, attempt]);

  const state = useMemo<ActivitiesState>(() => {
    if (onPhone.status !== 'ready') return onPhone;
    const hidden = new Set([...onPhone.deleted, ...onPhone.activities.map(({ id }) => id)]);
    const others = saved.copies.filter(({ id }) => !hidden.has(id));
    return {
      status: 'ready',
      activities: [...onPhone.activities, ...others].sort((a, b) => b.startedAt - a.startedAt),
      saved: saved.status,
    };
  }, [onPhone, saved]);

  const reload = () => {
    setSaved(({ copies }) => ({ status: 'loading', copies }));
    setAttempt((count) => count + 1);
  };
  return { state, reload };
}
