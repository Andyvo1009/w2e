// Writes tracks.json: made-up tracks with the route the app works out for each, so
// TestProcessMatchesTheApp can prove that the server measures the same. Run it with
// Node 22.18 or newer after changing the rules in either place:
//   node backend/internal/recording/testdata/generate.mjs
import { writeFileSync } from 'node:fs';

import { traceRoute } from '../../../../apps/src/features/recording/distance.ts';

// The same numbers on every run.
let seed = 81;
function random() {
  seed = (seed * 1_103_515_245 + 12_345) % 2_147_483_648;
  return seed / 2_147_483_648 - 0.5;
}

const start = Date.UTC(2026, 11, 24);
const round = (value, digits) => Number(value.toFixed(digits));

// Fixes along a path of [seconds, meters per second north, meters per second east] parts.
function track({ parts, every = 1, accuracy = 6, noise = 1, speed = true, change = () => {} }) {
  const points = [];
  let [at, north, east, segment] = [0, 0, 0, 1];
  const add = (metersPerSecond) => points.push({
    segment,
    recordedAt: start + at * 1000,
    latitude: round(10.7769 + (north + noise * random()) / 111_195, 7),
    longitude: round(106.7009 + (east + noise * random()) / 109_230, 7),
    accuracy: round(accuracy * (1 + random() / 2), 1),
    speed: speed ? round(Math.max(0, metersPerSecond + random() / 2), 2) : null,
  });
  for (const [seconds, up, right, kind] of parts) {
    if (kind === 'pause') segment++;
    for (let passed = 0; passed < seconds; passed += every) {
      at += every;
      north += up * every;
      east += right * every;
      if (!kind) add(Math.hypot(up, right));
    }
  }
  change(points);
  return points;
}

const moved = (point, meters) => { point.longitude = round(point.longitude + meters / 109_230, 7); };

const tracks = {
  'walk with turns': track({ parts: [[60, 1.4, 0], [60, 0, 1.4], [40, -1.4, 0]] }),
  'slow walk': track({ parts: [[150, 0.7, 0.2]], noise: 3 }),
  'run': track({ parts: [[90, 3, 1.5]], noise: 4 }),
  'walk without speeds': track({ parts: [[200, 1.4, 0]], every: 2, speed: false }),
  'walk with weak GPS': track({ parts: [[400, 1.3, 0.3]], every: 4, accuracy: 38, noise: 15 }),
  'walk with GPS between strong and weak': track({ parts: [[150, 1.4, 0]], accuracy: 30, noise: 10 }),
  'standing still': track({ parts: [[120, 0, 0]], noise: 8 }),
  'standing still without speeds': track({ parts: [[240, 0, 0]], every: 2, noise: 8, speed: false }),
  'a stop mid-walk with stray speeds': track({
    parts: [[50, 1.4, 0], [60, 0, 0], [50, 1.4, 0]],
    noise: 4,
    change: (points) => { points[70].speed = 2; points[90].speed = 1.5; points[20].speed = 0; },
  }),
  'a jump and unusable fixes': track({
    parts: [[120, 1.4, 0]],
    change: (points) => {
      for (const index of [40, 41, 42]) moved(points[index], 900);
      for (const index of [70, 71, 90]) points[index].accuracy = 80;
    },
  }),
  'a wrong first fix': track({ parts: [[80, 1.4, 0]], change: (points) => moved(points[0], 2000) }),
  'wrong first fixes that agree': track({
    parts: [[80, 0, 1.4]],
    change: (points) => points.slice(0, 5).forEach((point) => moved(point, -700)),
  }),
  'a pause while moving': track({ parts: [[60, 1.4, 0], [300, 5, 0, 'pause'], [60, 1.4, 0]] }),
  'two pauses, one without a move after it': track({
    parts: [[50, 1.4, 0], [30, 0, 0, 'pause'], [20, 0, 0], [30, 0, 0, 'pause'], [50, 0, -1.4]],
  }),
  'a gap in the signal': track({ parts: [[60, 1.4, 0], [90, 1.4, 0, 'gap'], [60, 1.4, 0]] }),
  'one fix': track({ parts: [[1, 0, 0]] }),
  'no usable fixes': track({ parts: [[30, 1.4, 0]], accuracy: 120 }),
  'a ride mid-walk': track({ parts: [[60, 1.4, 0], [60, 15, 0], [60, 1.4, 0]] }),
  'a ride with noisy fixes and a slow stretch': track({ parts: [[60, 1.4, 0], [40, 16, 4], [15, 5, 0], [40, 0, 17], [60, 0, 1.4]], noise: 8 }),
  'a ride from the start with few fixes': track({ parts: [[80, 14, 0], [100, 1.4, 0]], every: 4, speed: false }),
  'a ride through a gap in the signal': track({ parts: [[60, 1.4, 0], [30, 15, 0], [90, 15, 0, 'gap'], [30, 15, 0], [60, 1.4, 0]] }),
  'a ride through a tunnel, then a walk': track({ parts: [[60, 1.4, 0], [90, 14, 0, 'gap'], [120, 1.4, 0]] }),
  'a slower ride through a tunnel, then a walk': track({ parts: [[60, 1.4, 0], [90, 8, 0, 'gap'], [60, 0, 1.4]] }),
};

const cases = Object.entries(tracks).map(([name, points]) => {
  const { meters, lines } = traceRoute(points);
  return {
    name,
    meters,
    lines: lines.map((line) => line.map(({ latitude, longitude }) => [latitude, longitude])),
    // Segment, epoch milliseconds, latitude, longitude, accuracy and speed.
    points: points.map((point) => [point.segment, point.recordedAt, point.latitude, point.longitude, point.accuracy, point.speed]),
  };
});
writeFileSync(new URL('tracks.json', import.meta.url), `[\n${cases.map((one) => JSON.stringify(one)).join(',\n')}\n]\n`);
