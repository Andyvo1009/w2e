import { fix, walk } from '@/testing/track';

import type { TrackPoint } from '../types';
import { drawLines, hiddenRadius, hideEnds } from '../share-route';

// Meters between two places that are close together.
function metersApart(a: TrackPoint, b: TrackPoint) {
  const north = (a.latitude - b.latitude) * 111_195;
  const east = (a.longitude - b.longitude) * 111_195 * Math.cos((a.latitude * Math.PI) / 180);
  return Math.hypot(north, east);
}

function closest(lines: TrackPoint[][], place: TrackPoint) {
  return Math.min(...lines.flat().map((point) => metersApart(point, place)));
}

test('leaves out the start and finish', () => {
  const line = walk({ meters: 1_500 });
  const visible = hideEnds([line]);

  expect(visible).toHaveLength(1);
  expect(closest(visible, line[0])).toBeGreaterThanOrEqual(hiddenRadius - 0.1);
  expect(closest(visible, line.at(-1)!)).toBeGreaterThanOrEqual(hiddenRadius - 0.1);
  expect(visible[0].length).toBeGreaterThan(300);
});

test('shows nothing of a route that stays near its ends', () => {
  expect(hideEnds([walk({ meters: 390 })])).toEqual([]);
  expect(hideEnds([])).toEqual([]);
});

test('hides the start again where the route passes it midway', () => {
  const home = fix({ seconds: 0 });
  // Out to the east, back past home to the west, and up north.
  const line = [
    home,
    fix({ seconds: 1, east: 500 }),
    fix({ seconds: 2, east: 800 }),
    fix({ seconds: 3, east: 500, north: 20 }),
    fix({ seconds: 4, east: -500, north: 20 }),
    fix({ seconds: 5, east: -800 }),
    fix({ seconds: 6, east: -800, north: 900 }),
    fix({ seconds: 7, east: -800, north: 1_200 }),
  ];
  const visible = hideEnds([line]);

  // The straight line from 500 meters east to 500 west goes past home without a point there.
  expect(visible).toEqual([[line[1], line[2], line[3]], [line[4], line[5], line[6]]]);
});

test('hides the ends of the whole recording when it was paused', () => {
  const first = walk({ meters: 600 });
  const second = walk({ from: 600, meters: 600, since: 1_000, segment: 2 });
  const visible = hideEnds([first, second]);

  expect(visible).toHaveLength(2);
  expect(closest(visible, first[0])).toBeGreaterThanOrEqual(hiddenRadius - 0.1);
  expect(closest(visible, second.at(-1)!)).toBeGreaterThanOrEqual(hiddenRadius - 0.1);
});

test('draws the route inside the square', () => {
  const strokes = drawLines([[fix({ seconds: 0 }), fix({ seconds: 1, east: 400 }), fix({ seconds: 2, east: 400, north: 200 })]], 100);

  expect(strokes).toHaveLength(2);
  // East first, across the full width, and then up.
  expect(strokes[0].length).toBeCloseTo(100);
  expect(strokes[0].radians).toBeCloseTo(0);
  expect(strokes[1].length).toBeCloseTo(50);
  expect(strokes[1].radians).toBeCloseTo(-Math.PI / 2);
  expect(drawLines([], 100)).toEqual([]);
});
