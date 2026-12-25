import type { Position, TrackPoint } from './types';

export type LiveMapProps = {
  lines: TrackPoint[][];
  place: Pick<Position, 'latitude' | 'longitude'> | null;
  // Whether location is on. It is off while paused.
  live: boolean;
};

// Android has no map yet, for the reason in route-map.tsx. iOS uses live-map.ios.tsx.
export function LiveMap(props: LiveMapProps) {
  void props;
  return null;
}
