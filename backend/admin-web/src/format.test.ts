import { expect, test } from 'vitest';

import * as format from './format';

test('numbers follow Vietnamese grouping and decimals', () => {
  expect(format.formatCount(1234567)).toBe('1.234.567');
  expect(format.formatSigned(1000)).toBe('+1.000');
  expect(format.formatSigned(-250)).toBe('−250');
  expect(format.formatSpeed(3)).toBe('10,8 km/h');
  expect(format.formatPerStep(1.5)).toBe('1,5 m/bước');
  expect(format.formatVND(12500)).toBe('12.500 ₫');
  expect(format.formatMinutes(90)).toBe('2 phút');
  expect(format.formatMinutes(3900)).toBe('1 giờ 05 phút');
});

test('shares and averages of nothing are a dash', () => {
  expect(format.formatPart(0, 0)).toBe('—');
  expect(format.formatPart(1, 3)).toBe('33%');
  expect(format.formatPart(2, 3)).toBe('67%');
  expect(format.formatPart(1, 2)).toBe('50%');
  expect(format.formatPart(3, 3)).toBe('100%');
  expect(format.formatAverage(10, 0)).toBe('—');
  expect(format.formatAverage(25_001, 2)).toBe('12.501');
});

test('times are Vietnam time, whatever the zone of the computer', () => {
  expect(format.formatTime('2026-12-24T18:30:00Z')).toBe('25/12/2026 01:30');
  expect(format.formatDay('2026-12-05')).toBe('05/12/2026');
  expect(format.toInputTime('2026-12-01T01:00:00Z')).toBe('2026-12-01T08:00');
  expect(format.fromInputTime('2026-12-01T08:00')).toBe('2026-12-01T08:00:00+07:00');
});
