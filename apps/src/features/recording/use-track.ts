import { useEffect, useState } from 'react';
import { AppState } from 'react-native';

import { type Route, timeWithoutSignal, traceRoute } from './distance';
import { readTrack } from './recorder';
import { onRecordingChanged } from './recording-changes';
import type { Recording, TrackPoint } from './types';

export type Track = Route & { last: TrackPoint | null; withoutSignalMs: number };

export type TrackState = { status: 'loading' } | { status: 'error' } | { status: 'ready'; track: Track };

// Follows new points until the recording is finished. Stays loading while there is no recording.
export function useTrack(recording: Recording | null) {
  const id = recording?.id;
  const recordedMs = recording?.recordedMs ?? 0;
  const [state, setState] = useState<TrackState>({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const finished = recording?.status === 'finished';

  useEffect(() => {
    if (id === undefined) return;
    let current = true;
    let points: TrackPoint[] = [];
    let loading = Promise.resolve();
    const load = async () => {
      points = points.concat(await readTrack(id, points.at(-1)?.recordedAt));
      if (current) {
        const track = { ...traceRoute(points), last: points.at(-1) ?? null, withoutSignalMs: timeWithoutSignal(points, recordedMs) };
        setState({ status: 'ready', track });
      }
    };
    const refresh = () => {
      // One at a time, so no point is read twice.
      loading = loading.then(load).catch(() => {
        // Keep what is shown when only a later update fails.
        if (current) setState((previous) => previous.status === 'ready' ? previous : { status: 'error' });
      });
    };
    refresh();
    // Nobody sees the route in the background, so it catches up when the app is opened again.
    const unsubscribe = finished ? undefined : onRecordingChanged(() => {
      if (AppState.currentState !== 'background') refresh();
    });
    const subscription = finished ? undefined : AppState.addEventListener('change', (next) => {
      if (next === 'active') refresh();
    });
    return () => {
      current = false;
      unsubscribe?.();
      subscription?.remove();
    };
  }, [id, finished, recordedMs, attempt]);

  return { state, reload: () => setAttempt((count) => count + 1) };
}
