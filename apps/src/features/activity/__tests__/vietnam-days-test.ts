import { recentVietnamDays, startOfVietnamDay, vietnamDay } from '../vietnam-days';

test('starts the day at midnight in Vietnam', () => {
  expect(vietnamDay(new Date('2026-12-22T16:59:59Z'))).toBe('2026-12-22');
  expect(vietnamDay(new Date('2026-12-22T17:00:00Z'))).toBe('2026-12-23');
  expect(startOfVietnamDay('2026-12-23').toISOString()).toBe('2026-12-22T17:00:00.000Z');
});

test('lists recent days, newest first, across a new year', () => {
  expect(recentVietnamDays(new Date('2026-12-31T18:00:00Z'), 3)).toEqual(['2027-01-01', '2026-12-31', '2026-12-30']);
});
