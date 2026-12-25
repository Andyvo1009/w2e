import { useEffect, useState } from 'react';
import { AppState } from 'react-native';

import { type Route, timeWithoutSignal, traceRoute } from './distance';
import { paceOf } from './format';
import { readTrack } from './recorder';
import { onRecordingChanged } from './recording-changes';
import type { Recording, TrackPoint } from './types';

export type Track = Route & { last: TrackPoint | null; withoutSignalMs: number };

export type TrackState = { status: 'loading' } | { status: 'error' } | { status: 'ready'; track: Track };

export function hasRoute(track: Track) {
  return track.lines.length > 0;
}

// The way taken without GPS is unknown, so the pace covers only the part with a signal.
export function averagePace(ms: number, track: Track) {
  return paceOf(ms - track.withoutSignalMs, track.meters - track.gapMeters);
}

export async function loadTrack({ id, recordedMs }: Pick<Recording, 'id' | 'recordedMs'>): Promise<Track> {
  return trackOf(await readTrack(id), recordedMs);
}

function trackOf(points: TrackPoint[], recordedMs: number): Track {
  return { ...traceRoute(points), last: points.at(-1) ?? null, withoutSignalMs: timeWithoutSignal(points, recordedMs) };
}

// Follows new points until the recording is finished.
export function useTrack({ id, status, recordedMs }: Recording) {
  const [state, setState] = useState<TrackState>({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const finished = status === 'finished';

  useEffect(() => {
    let current = true;
    let points: TrackPoint[] = [];
    let loading = Promise.resolve();
    const load = async () => {
      points = points.concat(await readTrack(id, points.at(-1)?.recordedAt));
      if (current) setState({ status: 'ready', track: trackOf(points, recordedMs) });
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
