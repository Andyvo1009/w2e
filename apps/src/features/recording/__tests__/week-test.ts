import { renderHook, waitFor } from '@testing-library/react-native';

import type { Recording } from '../types';
import { useWeek } from '../use-week';
import { currentWeek } from '../week';

const days = ['2026-12-21', '2026-12-22', '2026-12-23', '2026-12-24', '2026-12-25', '2026-12-26', '2026-12-27'];

test.each([
  ['Monday just after midnight in Vietnam', '2026-12-20T17:00:00Z', 0],
  ['Wednesday', '2026-12-23T03:00:00Z', 2],
  ['Sunday just before midnight in Vietnam', '2026-12-27T16:59:59Z', 6],
])('finds the week on %s', (_, now, todayIndex) => {
  expect(currentWeek(new Date(now))).toEqual({ days, todayIndex });
});

function saved(id: string, startedAt: string, meters: number): Recording {
  return {
    id, kind: 'walk', status: 'finished', interrupted: false, startedAt: Date.parse(startedAt), recordedMs: 600_000, segmentStartedAt: null, upload: 'uploaded',
    saved: { meters, route: 'stored', lines: [] },
  };
}

test('adds up the recordings of this week per day in Vietnam', async () => {
  const activities = [
    saved('late-monday', '2026-12-21T16:59:00Z', 1_000),
    saved('early-tuesday', '2026-12-21T17:01:00Z', 2_000),
    saved('tuesday', '2026-12-22T05:00:00Z', 500),
    saved('last-sunday', '2026-12-20T16:59:00Z', 9_000),
  ];
  const { result } = await renderHook(() => useWeek(activities));

  await waitFor(() => expect(result.current).toEqual({
    todayIndex: 2, meters: [1_000, 2_500, 0, 0, 0, 0, 0], count: 3, recordedMs: 1_800_000,
  }));
});
