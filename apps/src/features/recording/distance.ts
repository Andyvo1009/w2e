import type { TrackPoint } from './types';

const earthRadius = 6_371_000;
// Fixes worse than this cannot place someone on a street.
export const usableAccuracy = 50;
const smallestMove = 5;
// Faster than any runner, so a move this fast is a GPS jump. The server uses the same limit.
const maxMetersPerSecond = 12;

function metersBetween(a: TrackPoint, b: TrackPoint) {
  const radians = Math.PI / 180;
  const latitude = (b.latitude - a.latitude) * radians;
  const longitude = (b.longitude - a.longitude) * radians;
  const h = Math.sin(latitude / 2) ** 2
    + Math.cos(a.latitude * radians) * Math.cos(b.latitude * radians) * Math.sin(longitude / 2) ** 2;
  return 2 * earthRadius * Math.asin(Math.min(1, Math.sqrt(h)));
}

// A run of fixes that agree with each other. Fixes counts all of them, standing still included.
type Path = { last: TrackPoint; meters: number; fixes: number };

function startPath(point: TrackPoint): Path {
  return { last: point, meters: 0, fixes: 1 };
}

// Adds the point to the path and returns true, or returns false when reaching it would be a jump.
// A move counts once it is larger than the error of the fix, so standing still adds no distance.
function extend(path: Path, point: TrackPoint) {
  const moved = metersBetween(path.last, point);
  if (moved >= Math.max(smallestMove, point.accuracy ?? 0)) {
    const seconds = (point.recordedAt - path.last.recordedAt) / 1000;
    if (moved > maxMetersPerSecond * seconds) return false;
    path.meters += moved;
    path.last = point;
  }
  path.fixes += 1;
  return true;
}

// Estimates the distance to show while recording. After a jump it follows both places until one
// has more fixes, because the earlier fixes can be the wrong ones, as when the first is far off.
export function estimateDistance(points: TrackPoint[]) {
  let total = 0;
  let path: Path | null = null;
  let other: Path | null = null;
  for (const point of points) {
    if (point.accuracy === null || point.accuracy > usableAccuracy) continue;
    if (path === null || path.last.segment !== point.segment) {
      total += path?.meters ?? 0;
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
  return total + (path?.meters ?? 0);
}
