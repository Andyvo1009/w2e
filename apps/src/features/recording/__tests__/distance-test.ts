import { fix, walk } from '@/testing/track';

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
  expect(traceRoute([])).toEqual({ meters: 0, gapMeters: 0, lines: [], latest: null });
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

test('draws the last line up to the newest place, but not across a pause', () => {
  const [a, b, latest] = walk({ meters: 6 });
  const route = { meters: 3, gapMeters: 0, lines: [[a, b]], latest };

  expect(linesToLatest(route)).toEqual([[a, b, latest]]);
  expect(linesToLatest({ ...route, latest: { ...latest, segment: 2 } })).toEqual([[a, b]]);
});
