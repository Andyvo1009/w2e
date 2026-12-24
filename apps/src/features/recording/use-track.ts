import { useEffect, useState } from 'react';

import { type Route, timeWithoutSignal, traceRoute } from './distance';
import { readTrack } from './recorder';
import { onRecordingChanged } from './recording-changes';
import type { Recording, TrackPoint } from './types';

export type Track = Route & { last: TrackPoint | null; withoutSignalMs: number };

export type TrackState = { status: 'loading' } | { status: 'error' } | { status: 'ready'; track: Track };

// Follows new points until the recording is finished.
export function useTrack({ id, status, recordedMs }: Recording) {
  const [state, setState] = useState<TrackState>({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const finished = status === 'finished';

  useEffect(() => {
    let current = true;
    const load = async () => {
      const points = await readTrack(id);
      if (current) {
        const track = { ...traceRoute(points), last: points.at(-1) ?? null, withoutSignalMs: timeWithoutSignal(points, recordedMs) };
        setState({ status: 'ready', track });
      }
    };
    const refresh = () => {
      load().catch(() => {
        // Keep what is shown when only a later update fails.
        if (current) setState((previous) => previous.status === 'ready' ? previous : { status: 'error' });
      });
    };
    refresh();
    const unsubscribe = finished ? undefined : onRecordingChanged(refresh);
    return () => {
      current = false;
      unsubscribe?.();
    };
  }, [id, finished, recordedMs, attempt]);

  return { state, reload: () => setAttempt((count) => count + 1) };
}
