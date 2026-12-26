import { fix, ride, walk } from '@/testing/track';

import { linesToLatest, timeWithoutSignal, traceRoute } from '../distance';
import { averagePace } from '../use-track';

test('measures a straight walk', () => {
  const route = traceRoute(walk({ meters: 900 }));

  expect(route.meters).toBeGreaterThan(890);
  expect(route.meters).toBeLessThan(910);
  expect(route.gapMeters).toBe(0);
  expect(route.lines).toHaveLength(1);
});

test('has no distance or line without points', () => {
  expect(traceRoute([])).toEqual({ meters: 0, gapMeters: 0, lines: [], latest: null, tooFast: false });
});

test('does not count GPS drift while standing still', () => {
  const drift = Array.from({ length: 60 }, (_, index) => fix({ seconds: index * 2, east: (index % 5) * 2, north: (index % 3) * 2, speed: 0 }));

  expect(traceRoute(drift)).toMatchObject({ meters: 0, lines: [] });
});

test('leaves out weak fixes and jumps', () => {
  const points = walk({ meters: 300 });
  const clean = traceRoute(points).meters;
  points.splice(50, 0, fix({ seconds: 99, east: 150, north: 400, accuracy: 80 }));
  points.splice(80, 0, fix({ seconds: 157, east: 230, north: 900 }));

  expect(traceRoute(points).meters).toBeCloseTo(clean, 0);
});

test('starts over when the first fix is the wrong one', () => {
  const route = traceRoute([fix({ seconds: -2, north: 5_000 }), ...walk({ meters: 300 })]);

  expect(route.meters).toBeGreaterThan(290);
  expect(route.meters).toBeLessThan(310);
});

test('does not join the places before and after a pause', () => {
  const route = traceRoute([...walk({ meters: 300 }), ...walk({ from: 1_300, meters: 300, since: 600, segment: 2 })]);

  expect(route.meters).toBeGreaterThan(580);
  expect(route.meters).toBeLessThan(620);
  expect(route.lines).toHaveLength(2);
});

test('keeps distance across a lost signal apart, and leaves it out of the pace', () => {
  const points = [...walk({ meters: 300 }), ...walk({ from: 600, meters: 300, since: 400 })];
  const recordedMs = 600_000;
  const route = traceRoute(points);
  const withoutSignalMs = timeWithoutSignal(points, recordedMs);

  expect(route.meters).toBeGreaterThan(880);
  expect(route.gapMeters).toBeGreaterThan(290);
  expect(route.gapMeters).toBeLessThan(310);
  // Two parts of 200 seconds have a signal.
  expect(withoutSignalMs).toBe(200_000);
  // 1.5 meters a second is 11:07 per kilometer.
  const pace = averagePace(recordedMs, { ...route, last: null, withoutSignalMs });
  expect(pace! / 1000).toBeGreaterThan(655);
  expect(pace! / 1000).toBeLessThan(680);
});

test('leaves out a ride, and does not join the places before and after it', () => {
  // Half a kilometer walked, 900 meters ridden at 15 meters a second, and half a kilometer walked.
  const before = walk({ meters: 510 });
  const riding = ride({ from: 510, meters: 900, since: 340 });
  const after = walk({ from: 1_413, meters: 510, since: 402 });

  expect(traceRoute([...before, ...riding])).toMatchObject({ tooFast: true });
  // The first place after the ride has no line yet, so none is drawn to it.
  const slowed = traceRoute([...before, ...riding, ...after.slice(0, 1)]);
  expect(slowed.tooFast).toBe(false);
  expect(linesToLatest(slowed)).toEqual(slowed.lines);

  const route = traceRoute([...before, ...riding, ...after]);
  expect(route.meters).toBeGreaterThan(1_000);
  expect(route.meters).toBeLessThan(1_030);
  expect(route).toMatchObject({ gapMeters: 0, tooFast: false });
  expect(route.lines).toHaveLength(2);
});

test('does not take GPS jumps for a ride', () => {
  const points = walk({ meters: 300 });
  points.push(fix({ seconds: 202, east: 303, north: 900 }));

  expect(traceRoute(points).tooFast).toBe(false);
  points.push(fix({ seconds: 204, east: 306 }), fix({ seconds: 206, east: 309, north: -900 }));
  expect(traceRoute(points).tooFast).toBe(false);
});

test('leaves out a gap in the signal that was crossed by riding', () => {
  // 90 seconds without a signal: 13 meters a second, 8 meters a second, and 5, which can be a run.
  const across = (meters: number) => traceRoute([...walk({ meters: 300 }), ...walk({ from: 300 + meters, meters: 300, since: 290 })]);

  for (const meters of [1_170, 720]) {
    expect(across(meters)).toMatchObject({ gapMeters: 0, tooFast: false });
    expect(across(meters).lines).toHaveLength(2);
    expect(across(meters).meters).toBeGreaterThan(540);
    expect(across(meters).meters).toBeLessThan(610);
  }
  expect(across(450).lines).toHaveLength(1);
  expect(across(450).meters).toBeGreaterThan(1_030);
});

test('draws the last line up to the newest place, but not across a pause', () => {
  const [a, b, latest] = walk({ meters: 6 });
  const route = { meters: 3, gapMeters: 0, lines: [[a, b]], latest, tooFast: false };

  expect(linesToLatest(route)).toEqual([[a, b, latest]]);
  expect(linesToLatest({ ...route, latest: { ...latest, segment: 2 } })).toEqual([[a, b]]);
});
