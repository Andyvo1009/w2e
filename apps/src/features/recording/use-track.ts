import { useEffect, useState } from 'react';

import { estimateDistance } from './distance';
import { readTrack } from './recorder';
import { onRecordingChanged } from './recording-changes';
import type { TrackPoint } from './types';

export type Track = { meters: number; last: TrackPoint | null };

export function useTrack(recordingID: string) {
  const [track, setTrack] = useState<Track>({ meters: 0, last: null });

  useEffect(() => {
    let current = true;
    const load = async () => {
      const points = await readTrack(recordingID);
      if (current) setTrack({ meters: estimateDistance(points), last: points.at(-1) ?? null });
    };
    const refresh = () => { load().catch(() => undefined); };
    refresh();
    const unsubscribe = onRecordingChanged(refresh);
    return () => {
      current = false;
      unsubscribe();
    };
  }, [recordingID]);

  return track;
}
