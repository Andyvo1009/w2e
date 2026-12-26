import { activityTitle, formatDay, formatDistance, formatDuration, formatMinutes, formatPace, formatWeekday, nextKilometer, paceOf, spokenDuration } from '../format';

test('gives the pace per kilometer', () => {
  expect(formatPace(paceOf(1_800_000, 5_000)!)).toBe('06:00 /km');
  expect(formatPace(paceOf(3_960_000, 1_000)!)).toBe('1:06:00 /km');
});

test('has no pace for a distance that is mostly GPS error', () => {
  expect(paceOf(60_000, 0)).toBeNull();
  expect(paceOf(60_000, 99)).toBeNull();
  expect(paceOf(60_000, 100)).toBe(600_000);
});

test('tells a walk from a run by the pace', () => {
  expect(activityTitle(500_000)).toBe('Đi bộ'); // 2 m/s
  expect(activityTitle(499_999)).toBe('Chạy bộ');
  expect(activityTitle(null)).toBe('Buổi tập');
});

test('writes distances the Vietnamese way', () => {
  expect(formatDistance(0)).toBe('0,00 km');
  expect(formatDistance(1_234)).toBe('1,23 km');
});

test('tells how far it is to the next kilometer, as the written distance does', () => {
  expect(nextKilometer(0)).toEqual({ label: '1 km', tenths: 0 });
  expect(nextKilometer(1_820)).toEqual({ label: '2 km', tenths: 8 });
  expect(nextKilometer(1_994)).toEqual({ label: '2 km', tenths: 9 });
  expect(nextKilometer(1_996)).toEqual({ label: '3 km', tenths: 0 }); // written as 2,00 km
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
