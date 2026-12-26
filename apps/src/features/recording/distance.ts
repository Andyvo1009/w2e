import type { TrackPoint } from './types';

// The server measures uploaded recordings with the same rules, in backend/internal/recording/process.go.
// Change both together, or another phone will show a different distance. Its tests compare the two with
// tracks from backend/internal/recording/testdata/generate.mjs: run that after a change here.
const earthRadius = 6_371_000;
// Fixes worse than this cannot place someone on a street.
export const usableAccuracy = 50;
// The phone's speed is only reliable with a better signal than that.
const speedAccuracy = 30;
// Slower than anyone walks, so the position only changes because of GPS drift.
const stillSpeed = 0.5;
const smallestMove = 3;
// Without a speed, a move has to be larger than this and than the errors of both fixes.
const smallestUnsureMove = 5;
// Faster than any runner, so a move this fast is a GPS jump, or a ride when it goes on.
const maxMetersPerSecond = 12;
// A ride is this fast for at least this long and this many moves in a row, which no GPS jump is.
const shortestRide = 10_000;
const fewestRideMoves = 3;
// Fixes arrive every few seconds, so a longer gap means the GPS signal was lost.
const longestGap = 30_000;
// Crossing a gap faster than this on average was no run, but a ride, as through a tunnel.
const maxGapMetersPerSecond = 6;

function metersBetween(a: TrackPoint, b: TrackPoint) {
  const radians = Math.PI / 180;
  const latitude = (b.latitude - a.latitude) * radians;
  const longitude = (b.longitude - a.longitude) * radians;
  const h = Math.sin(latitude / 2) ** 2
    + Math.cos(a.latitude * radians) * Math.cos(b.latitude * radians) * Math.sin(longitude / 2) ** 2;
  return 2 * earthRadius * Math.asin(Math.min(1, Math.sqrt(h)));
}

type Fix = TrackPoint & { accuracy: number };

function isUsable(point: TrackPoint): point is Fix {
  return point.accuracy !== null && point.accuracy <= usableAccuracy;
}

function follows(previous: Fix, point: Fix) {
  return metersBetween(previous, point) <= (maxMetersPerSecond * (point.recordedAt - previous.recordedAt)) / 1000;
}

// Says for each fix of a segment whether it was reached by riding. In every stretch just long enough
// to judge, most moves and the way from its first to its last fix have to be too fast. The moves also
// have to lead somewhere, because GPS jumps go back and forth.
function findRides(fixes: Fix[]) {
  const fast = fixes.map((fix, index) => index > 0 && !follows(fixes[index - 1], fix));
  const ridden = fixes.map(() => false);
  let from = 0;
  for (let to = fewestRideMoves; to < fixes.length; to++) {
    while (from + 1 <= to - fewestRideMoves && fixes[to].recordedAt - fixes[from + 1].recordedAt >= shortestRide) from++;
    if (fixes[to].recordedAt - fixes[from].recordedAt < shortestRide || follows(fixes[from], fixes[to])) continue;
    const moves = fast.slice(from + 1, to + 1);
    if (moves.filter(Boolean).length * 2 <= moves.length) continue;
    let covered = 0;
    for (let i = from + 1; i <= to; i++) covered += metersBetween(fixes[i - 1], fixes[i]);
    if (metersBetween(fixes[from], fixes[to]) * 2 <= covered) continue;
    ridden.fill(true, from + 1 + moves.indexOf(true), from + 1 + moves.lastIndexOf(true) + 1);
  }
  return ridden;
}

// Splits the usable fixes at every new segment and every ride, whose fixes are left out. The parts are
// never joined. TooFast says whether the newest fix is part of a ride.
function partsOf(points: TrackPoint[]) {
  const segments: Fix[][] = [];
  for (const point of points) {
    if (!isUsable(point)) continue;
    const fixes = segments.at(-1);
    if (fixes?.[0].segment === point.segment) fixes.push(point);
    else segments.push([point]);
  }
  const parts: Fix[][] = [];
  let tooFast = false;
  for (const fixes of segments) {
    const ridden = findRides(fixes);
    fixes.forEach((fix, index) => {
      if (ridden[index]) return;
      if (index === 0 || ridden[index - 1]) parts.push([]);
      parts[parts.length - 1].push(fix);
    });
    tooFast = ridden[ridden.length - 1];
  }
  return { parts, tooFast };
}

// Leaves out the jumps in a part. After a jump it follows both places until one has more fixes,
// because the earlier fixes can be the wrong ones, as when the first is far off.
function plausibleFixes(part: Fix[]) {
  let fixes: Fix[] = [];
  let other: Fix[] = [];
  for (const point of part) {
    const latest = fixes.at(-1);
    if (!latest || follows(latest, point)) {
      fixes.push(point);
      other = [];
    } else {
      const latestOther = other.at(-1);
      if (latestOther && follows(latestOther, point)) other.push(point);
      else other = [point];
      if (other.length > fixes.length) {
        fixes = other;
        other = [];
      }
    }
  }
  return fixes;
}

// Splits a part where the signal was lost and the user came out of the gap too far away for a run.
function splitAtRiddenGaps(fixes: Fix[]) {
  const parts: Fix[][] = [];
  fixes.forEach((fix, index) => {
    const previous = fixes[index - 1];
    const gap = previous ? fix.recordedAt - previous.recordedAt : 0;
    if (!previous || (gap > longestGap && metersBetween(previous, fix) > (maxGapMetersPerSecond * gap) / 1000)) parts.push([]);
    parts[parts.length - 1].push(fix);
  });
  return parts;
}

type Motion = 'moving' | 'still' | 'unknown';

// Uses the middle of three neighboring speeds, so one stray reading does not start or stop a move.
function motionAt(fixes: Fix[], index: number): Motion {
  const speedOf = (fix: Fix | undefined) => fix && fix.accuracy <= speedAccuracy ? fix.speed : null;
  if (speedOf(fixes[index]) === null) return 'unknown';
  const speeds = [fixes[index - 1], fixes[index], fixes[index + 1]].map(speedOf).filter((speed) => speed !== null);
  speeds.sort((a, b) => a - b);
  return speeds[(speeds.length - 1) >> 1] < stillSpeed ? 'still' : 'moving';
}

// How far a position is expected to change per second, as a variance in square meters.
const movingSpread = 3;
const stillSpread = 0.02;
// GPS error drifts slowly, so between two fixes only this part of the reported accuracy is noise.
const noiseShare = 0.2;

// Evens out the jitter between fixes with a Kalman filter, first forward and then backward so the
// line does not lag behind. It is light on purpose: more would cut corners.
function smooth(fixes: Fix[], motions: Motion[]): Fix[] {
  const line = fixes.map((fix) => ({ ...fix }));
  const noise = fixes.map(({ accuracy }) => (Math.max(accuracy, 3) * noiseShare) ** 2);
  const known = [noise[0]];
  const expected = [noise[0]];
  for (let i = 1; i < line.length; i++) {
    const seconds = (line[i].recordedAt - line[i - 1].recordedAt) / 1000;
    expected[i] = known[i - 1] + (motions[i] === 'still' ? stillSpread : movingSpread) * seconds;
    const trust = expected[i] / (expected[i] + noise[i]);
    line[i].latitude = line[i - 1].latitude + trust * (line[i].latitude - line[i - 1].latitude);
    line[i].longitude = line[i - 1].longitude + trust * (line[i].longitude - line[i - 1].longitude);
    known[i] = (1 - trust) * expected[i];
  }
  for (let i = line.length - 2; i >= 0; i--) {
    const trust = known[i] / expected[i + 1];
    line[i].latitude += trust * (line[i + 1].latitude - line[i].latitude);
    line[i].longitude += trust * (line[i + 1].longitude - line[i].longitude);
  }
  return line;
}

// The distance, and one line for the map per part: a segment, or a stretch of one before or after a
// ride or a gap crossed by riding. In the route, segment is the number of the part. Parts without a move have no line. GapMeters
// is the part of the distance that crosses a gap in the signal. Latest is the newest good place, which
// can be a little past the end of the last line. TooFast says that the user is riding now.
export type Route = { meters: number; gapMeters: number; lines: TrackPoint[][]; latest: TrackPoint | null; tooFast: boolean };

// Works out the route from the saved points.
export function traceRoute(points: TrackPoint[]): Route {
  const { parts, tooFast } = partsOf(points);
  const route: Route = { meters: 0, gapMeters: 0, lines: [], latest: null, tooFast };
  parts.flatMap((part) => splitAtRiddenGaps(plausibleFixes(part))).forEach((fixes, number) => {
    const motions = fixes.map((_, index) => motionAt(fixes, index));
    const smoothed = smooth(fixes, motions).map((fix) => ({ ...fix, segment: number + 1 }));
    let last = smoothed[0];
    const line = [last];
    for (let i = 1; i < smoothed.length; i++) {
      const fix = smoothed[i];
      if (motions[i] === 'still') continue;
      const meters = metersBetween(last, fix);
      const needed = motions[i] === 'moving' ? smallestMove : Math.max(smallestUnsureMove, last.accuracy + fix.accuracy);
      if (meters < needed) continue;
      route.meters += meters;
      if (fix.recordedAt - smoothed[i - 1].recordedAt > longestGap) route.gapMeters += meters;
      line.push(fix);
      last = fix;
    }
    if (line.length > 1) route.lines.push(line);
    route.latest = smoothed[smoothed.length - 1];
  });
  return route;
}

// The lines with the last one drawn up to the newest place, for the map during a recording.
export function linesToLatest({ lines, latest }: Route): TrackPoint[][] {
  const line = lines.at(-1);
  if (!line || !latest || line[0].segment !== latest.segment) return lines;
  return [...lines.slice(0, -1), [...line, latest]];
}

// Time in the recording without a usable fix, so the screen can say that distance may be missing.
export function timeWithoutSignal(points: TrackPoint[], recordedMs: number) {
  let covered = 0;
  let last: TrackPoint | null = null;
  for (const point of points) {
    if (!isUsable(point)) continue;
    const gap = last?.segment === point.segment ? point.recordedAt - last.recordedAt : 0;
    if (gap <= longestGap) covered += gap;
    last = point;
  }
  return Math.max(0, recordedMs - covered);
}
