import type { Position, TrackPoint } from './types';

export type LiveMapProps = {
  lines: TrackPoint[][];
  place: Pick<Position, 'latitude' | 'longitude'> | null;
  // Whether location is on. It is off while paused.
  live: boolean;
  // How much of the map the controls cover, so the user stays in the middle of the rest.
  covered?: { top: number; bottom: number };
};

export const hasMap = false;

// Android has no map yet, for the reason in route-map.tsx. iOS uses live-map.ios.tsx.
export function LiveMap(props: LiveMapProps) {
  void props;
  return null;
}
