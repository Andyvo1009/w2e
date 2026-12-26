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

// Below this many meters a map would be zoomed in to a few houses.
export const smallestMap = 300;

// Where the middle of the lines is, in meters from their first point, and how many meters their longer side has.
function extentOf(places: Place[][]) {
  const all = places.flat();
  const range = (values: number[]) => values.reduce(([low, high], value) => [Math.min(low, value), Math.max(high, value)], [Infinity, -Infinity]);
  const [west, east] = range(all.map(({ x }) => x));
  const [south, north] = range(all.map(({ y }) => y));
  return { x: (west + east) / 2, y: (south + north) / 2, meters: Math.max(east - west, north - south) };
}

// Cuts a line into dashes that go on around its corners. A dash of 0 becomes a dot.
export function dashLine(points: Place[], dashes: readonly number[]): Stroke[] {
  const strokes: Stroke[] = [];
  let part = 0;
  let left = dashes[0];
  points.slice(1).forEach((to, index) => {
    const from = points[index];
    const length = Math.hypot(to.x - from.x, to.y - from.y);
    const radians = Math.atan2(to.y - from.y, to.x - from.x);
    const add = (start: number, end: number) => {
      const middle = (start + end) / 2;
      strokes.push({ x: from.x + Math.cos(radians) * middle, y: from.y + Math.sin(radians) * middle, length: end - start, radians });
    };
    let at = 0;
    while (at < length) {
      const end = Math.min(length, at + left);
      if (part % 2 === 0) add(at, end);
      left -= end - at;
      at = end;
      if (left > 0) break;
      part = (part + 1) % dashes.length;
      left = dashes[part];
    }
  });
  return strokes;
}

// Scales the lines to fit a square, with north at the top. A short route stays smaller than the
// square when it would show fewer meters than `smallest`.
export function drawLines(lines: TrackPoint[][], side: number, smallest = 1, dashes: readonly number[] | null = null): Stroke[] {
  if (lines.length === 0) return [];
  const places = lines.map((line) => line.map(placeFrom(lines[0][0])));
  const middle = extentOf(places);
  const scale = side / Math.max(middle.meters, smallest);
  const strokes: Stroke[] = [];
  for (const line of places) {
    const points = line.map(({ x, y }) => ({ x: side / 2 + (x - middle.x) * scale, y: side / 2 - (y - middle.y) * scale }));
    const corners = [points[0]];
    points.slice(1).forEach((to, index) => {
      const from = corners[corners.length - 1];
      if (Math.hypot(to.x - from.x, to.y - from.y) >= shortestStroke || index === points.length - 2) corners.push(to);
    });
    // A dash without an end is a line that is not cut.
    strokes.push(...dashLine(corners, dashes ?? [Infinity]));
  }
  return strokes;
}

export type Area = { latitude: number; longitude: number; latitudeDelta: number; longitudeDelta: number };

// The part of the world behind a card, so that its streets match the lines that drawLines puts in
// the square. It depends only on the lines it gets, so hidden ends do not move it.
export function areaBehind(lines: TrackPoint[][], square: { left: number; top: number; side: number }, card: { width: number; height: number }): Area {
  const origin = lines[0][0];
  const middle = extentOf(lines.map((line) => line.map(placeFrom(origin))));
  const metersPerPoint = Math.max(middle.meters, smallestMap) / square.side;
  const east = metersPerDegree * Math.cos((origin.latitude * Math.PI) / 180);
  const x = middle.x + (card.width / 2 - square.left - square.side / 2) * metersPerPoint;
  const y = middle.y - (card.height / 2 - square.top - square.side / 2) * metersPerPoint;
  return {
    latitude: origin.latitude + y / metersPerDegree,
    longitude: origin.longitude + x / east,
    latitudeDelta: (card.height * metersPerPoint) / metersPerDegree,
    longitudeDelta: (card.width * metersPerPoint) / east,
  };
}
