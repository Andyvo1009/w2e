import type { TrackPoint } from './types';

const earthRadius = 6_371_000;
// Keep these limits the same as the server's in backend/internal/recording/process.go, so the
// distance on screen matches the saved one. Fixes worse than this cannot place someone on a street.
export const usableAccuracy = 50;
const smallestMove = 5;
// Faster than any runner, so a move this fast is a GPS jump.
const maxMetersPerSecond = 12;
// Fixes arrive every few seconds, so a longer gap means the GPS signal was lost.
const longestGap = 30_000;

function metersBetween(a: TrackPoint, b: TrackPoint) {
  const radians = Math.PI / 180;
  const latitude = (b.latitude - a.latitude) * radians;
  const longitude = (b.longitude - a.longitude) * radians;
  const h = Math.sin(latitude / 2) ** 2
    + Math.cos(a.latitude * radians) * Math.cos(b.latitude * radians) * Math.sin(longitude / 2) ** 2;
  return 2 * earthRadius * Math.asin(Math.min(1, Math.sqrt(h)));
}

// A run of fixes that agree with each other. Moved is where the last counted move ended, latest is
// the newest fix, line holds the ends of all counted moves, and fixes counts every fix, standing
// still included. GapMeters is the part of the distance that crosses a gap in the signal.
type Path = { moved: TrackPoint; latest: TrackPoint; line: TrackPoint[]; meters: number; gapMeters: number; fixes: number };

function startPath(point: TrackPoint): Path {
  return { moved: point, latest: point, line: [point], meters: 0, gapMeters: 0, fixes: 1 };
}

// Adds the point to the path and returns true, or returns false when reaching it would be a jump.
// A move counts once it is larger than the errors of both fixes, so drift while standing still adds
// little distance.
function extend(path: Path, point: TrackPoint) {
  const meters = metersBetween(path.moved, point);
  if (meters >= Math.max(smallestMove, (path.moved.accuracy ?? 0) + (point.accuracy ?? 0))) {
    // Measured from the newest fix: after standing still, a jump would look slow from the last move.
    const seconds = (point.recordedAt - path.latest.recordedAt) / 1000;
    if (metersBetween(path.latest, point) > maxMetersPerSecond * seconds) return false;
    path.meters += meters;
    if (point.recordedAt - path.latest.recordedAt > longestGap) path.gapMeters += meters;
    path.moved = point;
    path.line.push(point);
  }
  path.latest = point;
  path.fixes += 1;
  return true;
}

// The distance, and one line per segment for the map. Segments without a move have no line.
export type Route = { meters: number; gapMeters: number; lines: TrackPoint[][] };

// Works out the route from the saved points. After a jump it follows both places until one
// has more fixes, because the earlier fixes can be the wrong ones, as when the first is far off.
export function traceRoute(points: TrackPoint[]): Route {
  const route: Route = { meters: 0, gapMeters: 0, lines: [] };
  const add = (path: Path | null) => {
    if (path === null || path.line.length < 2) return;
    route.meters += path.meters;
    route.gapMeters += path.gapMeters;
    route.lines.push(path.line);
  };
  let path: Path | null = null;
  let other: Path | null = null;
  for (const point of points) {
    if (point.accuracy === null || point.accuracy > usableAccuracy) continue;
    if (path === null || path.latest.segment !== point.segment) {
      add(path);
      path = startPath(point);
      other = null;
    } else if (extend(path, point)) {
      other = null;
    } else {
      if (other === null || !extend(other, point)) other = startPath(point);
      if (other.fixes > path.fixes) {
        path = other;
        other = null;
      }
    }
  }
  add(path);
  return route;
}

// Time in the recording without a usable fix, so the screen can say that distance may be missing.
export function timeWithoutSignal(points: TrackPoint[], recordedMs: number) {
  let covered = 0;
  let last: TrackPoint | null = null;
  for (const point of points) {
    if (point.accuracy === null || point.accuracy > usableAccuracy) continue;
    const gap = last?.segment === point.segment ? point.recordedAt - last.recordedAt : 0;
    if (gap <= longestGap) covered += gap;
    last = point;
  }
  return Math.max(0, recordedMs - covered);
}
