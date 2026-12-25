import { formatDay, formatDistance, formatDuration, formatMinutes, formatPace, formatWeekday, paceOf, spokenDuration } from '../format';

test('gives the pace per kilometer', () => {
  expect(formatPace(paceOf(1_800_000, 5_000)!)).toBe('06:00 /km');
  expect(formatPace(paceOf(3_960_000, 1_000)!)).toBe('1:06:00 /km');
});

test('has no pace for a distance that is mostly GPS error', () => {
  expect(paceOf(60_000, 0)).toBeNull();
  expect(paceOf(60_000, 99)).toBeNull();
  expect(paceOf(60_000, 100)).toBe(600_000);
});

test('writes distances the Vietnamese way', () => {
  expect(formatDistance(0)).toBe('0,00 km');
  expect(formatDistance(1_234)).toBe('1,23 km');
});

test('writes durations', () => {
  expect(formatDuration(312_900)).toBe('05:12');
  expect(formatDuration(3_723_000)).toBe('1:02:03');
  expect(spokenDuration(3_723_000)).toBe('1 giờ 2 phút 3 giây');
  expect(formatMinutes(5_160_000)).toBe('1 giờ 26 phút');
});

test('uses the day in Vietnam', () => {
  const at = Date.parse('2026-12-24T17:30:00Z');

  expect(formatDay(at)).toBe('25/12/2026');
  expect(formatWeekday(at)).toBe('thứ sáu, 25/12');
});
