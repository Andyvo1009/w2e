import type { Recording } from './types';

export function activityStatus(status: Recording['status']) {
  return `${status === 'paused' ? 'Đang tạm dừng' : 'Đang ghi'} buổi tập`;
}

const dateTime = new Intl.DateTimeFormat('vi-VN', {
  weekday: 'long',
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  timeZone: 'Asia/Ho_Chi_Minh',
});
const day = new Intl.DateTimeFormat('vi-VN', {
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  timeZone: 'Asia/Ho_Chi_Minh',
});
const shortDay = new Intl.DateTimeFormat('vi-VN', { day: '2-digit', month: '2-digit', timeZone: 'Asia/Ho_Chi_Minh' });
const weekday = new Intl.DateTimeFormat('vi-VN', { weekday: 'long', timeZone: 'Asia/Ho_Chi_Minh' });
const kilometers = new Intl.NumberFormat('vi-VN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export function formatDuration(ms: number) {
  const seconds = Math.floor(ms / 1000);
  const parts = [Math.floor(seconds / 60) % 60, seconds % 60].map((part) => String(part).padStart(2, '0'));
  const hours = Math.floor(seconds / 3600);
  return hours > 0 ? `${hours}:${parts.join(':')}` : parts.join(':');
}

// Reads the duration in words, because screen readers read "05:12" as a time of day.
export function spokenDuration(ms: number) {
  const seconds = Math.floor(ms / 1000);
  return `${Math.floor(seconds / 3600)} giờ ${Math.floor(seconds / 60) % 60} phút ${seconds % 60} giây`;
}

export function formatKilometers(meters: number) {
  return kilometers.format(meters / 1000);
}

export function formatDistance(meters: number) {
  return `${formatKilometers(meters)} km`;
}

// The next whole kilometer, and how many tenths of the way there are done. Rounds like
// formatDistance, so it always fits the distance next to it.
export function nextKilometer(meters: number) {
  const hundredths = Math.round(meters / 10);
  return { label: `${Math.floor(hundredths / 100) + 1} km`, tenths: Math.floor((hundredths % 100) / 10) };
}

export function formatStart(at: number) {
  return dateTime.format(new Date(at));
}

export function formatDay(at: number) {
  return day.format(new Date(at));
}

// For example "thứ sáu, 25/12".
export function formatWeekday(at: number) {
  const date = new Date(at);
  // Without the year, vi-VN writes 25-12 instead of the usual 25/12.
  return `${weekday.format(date).toLocaleLowerCase('vi-VN')}, ${shortDay.format(date).replace('-', '/')}`;
}

// For example "1 giờ 26 phút".
export function formatMinutes(ms: number) {
  const minutes = Math.floor(ms / 60_000);
  const hours = Math.floor(minutes / 60);
  return hours > 0 ? `${hours} giờ ${minutes % 60} phút` : `${minutes} phút`;
}

// Too short a distance gives a pace that is mostly GPS error.
const shortestForPace = 100;

// Milliseconds per kilometer, or null when the distance is too short to tell.
export function paceOf(ms: number, meters: number) {
  return meters < shortestForPace ? null : ms / (meters / 1000);
}

// Milliseconds per kilometer at 2 m/s, where most people start to run. The server labels recordings by
// the same rule: see kindOf in backend/internal/recording/model.go.
const slowestRun = 500_000;

// Null when the pace is not known.
export function kindOf(pace: number | null) {
  if (pace === null) return null;
  return pace < slowestRun ? 'run' : 'walk';
}

export function activityTitle(pace: number | null) {
  const kind = kindOf(pace);
  return kind === null ? 'Buổi tập' : kind === 'run' ? 'Chạy bộ' : 'Đi bộ';
}

export function formatPace(pace: number) {
  return `${formatDuration(pace)} /km`;
}

export function spokenPace(pace: number) {
  return `${spokenDuration(pace)} mỗi ki lô mét`;
}
