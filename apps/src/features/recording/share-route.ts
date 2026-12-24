import type { TrackPoint } from './types';

// The route within this many meters of the start and finish is left out, as they are often the user's home.
export const hiddenRadius = 200;

const metersPerDegree = 111_195;

type Place = { x: number; y: number };

// Meters east and north of the origin, which is accurate enough over the length of a walk.
function placeFrom(origin: TrackPoint) {
  const east = metersPerDegree * Math.cos((origin.latitude * Math.PI) / 180);
  return ({ latitude, longitude }: TrackPoint): Place => ({
    x: (longitude - origin.longitude) * east,
    y: (latitude - origin.latitude) * metersPerDegree,
  });
}

// How close the straight line from a to b comes to the center.
function metersFromLine(center: TrackPoint, a: TrackPoint, b: TrackPoint) {
  const place = placeFrom(center);
  const from = place(a);
  const to = place(b);
  const x = to.x - from.x;
  const y = to.y - from.y;
  const length = x * x + y * y;
  const along = length === 0 ? 0 : Math.min(1, Math.max(0, -(from.x * x + from.y * y) / length));
  return Math.hypot(from.x + along * x, from.y + along * y);
}

// Leaves out every part of the route near the start or finish, also where it passes them midway.
export function hideEnds(lines: TrackPoint[][]) {
  const start = lines[0]?.[0];
  const finish = lines.at(-1)?.at(-1);
  if (!start || !finish) return [];
  const visible: TrackPoint[][] = [];
  for (const line of lines) {
    let part: TrackPoint[] = [];
    for (let i = 1; i < line.length; i++) {
      const [a, b] = [line[i - 1], line[i]];
      if (metersFromLine(start, a, b) < hiddenRadius || metersFromLine(finish, a, b) < hiddenRadius) {
        part = [];
        continue;
      }
      if (part.length === 0) {
        part = [a];
        visible.push(part);
      }
      part.push(b);
    }
  }
  return visible;
}

// One straight piece of the drawing: its middle, length and direction.
export type Stroke = { x: number; y: number; length: number; radians: number };

// Shorter pieces cannot be seen, and leaving them out keeps the drawing light.
const shortestStroke = 2;

// Scales the lines to fit a square, with north at the top.
export function drawLines(lines: TrackPoint[][], side: number): Stroke[] {
  if (lines.length === 0) return [];
  const place = placeFrom(lines[0][0]);
  const places = lines.map((line) => line.map(place));
  const all = places.flat();
  const range = (values: number[]) => values.reduce(([low, high], value) => [Math.min(low, value), Math.max(high, value)], [Infinity, -Infinity]);
  const [west, east] = range(all.map(({ x }) => x));
  const [south, north] = range(all.map(({ y }) => y));
  const scale = side / Math.max(east - west, north - south, 1);
  const strokes: Stroke[] = [];
  for (const line of places) {
    const points = line.map(({ x, y }) => ({
      x: side / 2 + (x - (west + east) / 2) * scale,
      y: side / 2 - (y - (south + north) / 2) * scale,
    }));
    let from = points[0];
    points.slice(1).forEach((to, index) => {
      const length = Math.hypot(to.x - from.x, to.y - from.y);
      if (length < shortestStroke && index < points.length - 2) return;
      strokes.push({ x: (from.x + to.x) / 2, y: (from.y + to.y) / 2, length, radians: Math.atan2(to.y - from.y, to.x - from.x) });
      from = to;
    });
  }
  return strokes;
}
