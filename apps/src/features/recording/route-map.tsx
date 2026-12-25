import { NoRouteMap } from './no-route-map';
import type { TrackPoint } from './types';

export type RouteMapProps = { lines: TrackPoint[][]; label: string };

// Web has no map. iOS and Android use route-map.native.tsx.
export function RouteMap(props: RouteMapProps) {
  void props;
  return <NoRouteMap />;
}
