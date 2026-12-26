import { fix, walk } from '@/testing/track';

import type { TrackPoint } from '../types';
import { areaBehind, dashLine, drawLines, hiddenRadius, hideEnds, smallestMap } from '../share-route';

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

describe('a dashed line', () => {
  const corner = [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 10 }];

  test('goes on around a corner', () => {
    const strokes = dashLine(corner, [6, 2]);

    // 0 to 6, then 8 to 14 in two pieces, then 16 to 20.
    expect(strokes.map(({ length }) => length)).toEqual([6, 2, 4, 4]);
    expect(strokes[1].x).toBeCloseTo(9);
    expect(strokes[2].y).toBeCloseTo(2);
  });

  test('has dots where a dash has no length', () => {
    expect(dashLine(corner, [0, 5]).map(({ length }) => length)).toEqual([0, 0, 0, 0]);
  });

  test('is one piece for each side without dashes', () => {
    expect(dashLine(corner, [Infinity]).map(({ length }) => length)).toEqual([10, 10]);
  });
});

test('draws a very short route smaller than the square on a map', () => {
  const [stroke] = drawLines([[fix({ seconds: 0 }), fix({ seconds: 1, east: 30 })]], 100, 300);

  expect(stroke.length).toBeCloseTo(10);
  expect(stroke.x).toBeCloseTo(50);
});

describe('the map behind the route', () => {
  const card = { width: 360, height: 450 };
  const square = { left: 40, top: 200, side: 200 };

  // Where a place is on the card, for a map that shows this area.
  function onCard({ latitude, longitude }: TrackPoint, area: ReturnType<typeof areaBehind>) {
    return {
      x: card.width * (0.5 + (longitude - area.longitude) / area.longitudeDelta),
      y: card.height * (0.5 - (latitude - area.latitude) / area.latitudeDelta),
    };
  }

  test('has its streets under the drawn route', () => {
    const line = [fix({ seconds: 0 }), fix({ seconds: 1, east: 800 }), fix({ seconds: 2, east: 800, north: 400 })];
    const area = areaBehind([line], square, card);
    const [first, second] = drawLines([line], square.side, smallestMap);
    const [a, b, c] = line.map((point) => onCard(point, area));

    expect((a.x + b.x) / 2).toBeCloseTo(square.left + first.x, 1);
    expect((a.y + b.y) / 2).toBeCloseTo(square.top + first.y, 1);
    expect((b.x + c.x) / 2).toBeCloseTo(square.left + second.x, 1);
    expect((b.y + c.y) / 2).toBeCloseTo(square.top + second.y, 1);
  });

  test('is not zoomed in to a few houses', () => {
    const { latitudeDelta } = areaBehind([[fix({ seconds: 0 }), fix({ seconds: 1, east: 20 })]], square, card);

    expect(latitudeDelta * 111_195).toBeCloseTo((smallestMap * card.height) / square.side);
  });
});
