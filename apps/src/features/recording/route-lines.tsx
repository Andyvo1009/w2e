import { Polyline } from 'react-native-maps';

import { palette, size } from '@/styles/tokens';

import type { TrackPoint } from './types';

// Only for the iOS maps: see route-map.tsx.
export function RouteLines({ lines }: { lines: TrackPoint[][] }) {
  return lines.map((line) => (
    <Polyline
      key={line[0].segment}
      coordinates={line}
      strokeColor={palette.forest}
      strokeWidth={size.routeLine}
      lineCap="round"
      lineJoin="round"
    />
  ));
}
