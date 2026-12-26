import { usableAccuracy } from './distance';
import type { Position } from './types';

export const lostAfter = 15_000;

export type Signal = 'searching' | 'weak' | 'good';

export function signalOf(last: Position | null, now: number): Signal {
  if (last === null || now - last.recordedAt > lostAfter) return 'searching';
  if (last.accuracy === null || last.accuracy > usableAccuracy) return 'weak';
  return 'good';
}

// `off` is before the user allows location.
export const signalName: Record<Signal | 'off', string> = { off: 'GPS chưa bật', searching: 'Đang tìm GPS', weak: 'GPS yếu', good: 'GPS tốt' };

export const tooFastText = 'Bạn đang di chuyển quá nhanh, quãng đường tạm không được tính.';

export const signalText: Record<Signal, string> = {
  searching: 'Đang tìm tín hiệu GPS.',
  weak: 'Tín hiệu GPS yếu, quãng đường có thể thiếu.',
  good: 'Tín hiệu GPS tốt.',
};
