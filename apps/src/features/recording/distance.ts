import type { TrackPoint } from './types';

const earthRadius = 6_371_000;
// Keep these limits the same as the server's in backend/internal/recording/process.go, so the
// distance on screen matches the saved one. Fixes worse than this cannot place someone on a street.
export const usableAccuracy = 50;
const smallestMove = 5;
// Faster than any runner, so a move this fast is a GPS jump.
const maxMetersPerSecond = 12;

function metersBetween(a: TrackPoint, b: TrackPoint) {
  const radians = Math.PI / 180;
  const latitude = (b.latitude - a.latitude) * radians;
  const longitude = (b.longitude - a.longitude) * radians;
  const h = Math.sin(latitude / 2) ** 2
    + Math.cos(a.latitude * radians) * Math.cos(b.latitude * radians) * Math.sin(longitude / 2) ** 2;
  return 2 * earthRadius * Math.asin(Math.min(1, Math.sqrt(h)));
}

// A run of fixes that agree with each other. Moved is where the last counted move ended, latest is
// the newest fix, and fixes counts all of them, standing still included.
type Path = { moved: TrackPoint; latest: TrackPoint; meters: number; fixes: number };

function startPath(point: TrackPoint): Path {
  return { moved: point, latest: point, meters: 0, fixes: 1 };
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
    path.moved = point;
  }
  path.latest = point;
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
    if (path === null || path.latest.segment !== point.segment) {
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
