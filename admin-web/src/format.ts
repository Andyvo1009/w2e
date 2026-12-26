const counts = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 0 });
const decimals = new Intl.NumberFormat('vi-VN', { minimumFractionDigits: 1, maximumFractionDigits: 1 });

/** Groups digits the Vietnamese way: 1.000. */
export const formatCount = (value: number) => counts.format(value);

/** A ledger amount with its sign, such as +1.000 or −250. */
export const formatSigned = (value: number) => (value < 0 ? '−' : '+') + formatCount(Math.abs(value));

/** Meters a second as km/h, such as 10,8 km/h. */
export const formatSpeed = (metersPerSecond: number) => `${decimals.format(metersPerSecond * 3.6)} km/h`;

/** A share as a whole percentage, such as 31%. */
export const formatShare = (share: number) => `${Math.round(share * 100)}%`;

/** Meters a step, such as 1,6 m/bước. */
export const formatPerStep = (meters: number) => `${decimals.format(meters)} m/bước`;

/** Seconds as minutes, or hours and minutes. */
export function formatMinutes(seconds: number): string {
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes} phút`;
  return `${Math.floor(minutes / 60)} giờ ${String(minutes % 60).padStart(2, '0')} phút`;
}

/** Part of a total as a whole percentage, or a dash when there is no total. */
export const formatPart = (part: number, total: number) => (total === 0 ? '—' : formatShare(part / total));

/** An average as a whole number, or a dash when there is nothing to average. */
export const formatAverage = (sum: number, count: number) => (count === 0 ? '—' : formatCount(sum / count));

export const formatVND = (value: number) => `${formatCount(value)} ₫`;

// Vietnam has one zone and no daylight saving time.
const VIETNAM = '+07:00';
const VIETNAM_OFFSET_MS = 7 * 60 * 60 * 1000;

/** A time as a datetime-local input holds it, in Vietnam time whatever the computer's zone. */
export const toInputTime = (time: string | Date) =>
  new Date(new Date(time).getTime() + VIETNAM_OFFSET_MS).toISOString().slice(0, 16);

/** The time in a datetime-local input, read as Vietnam time. */
export const fromInputTime = (value: string) => `${value.slice(0, 16)}:00${VIETNAM}`;

/** Such as 24/12/2026 08:30, in Vietnam time. */
export function formatTime(time: string): string {
  const [date = '', clock = ''] = toInputTime(time).split('T');
  return `${formatDay(date)} ${clock}`;
}

/** A YYYY-MM-DD date, such as 24/12/2026. */
export const formatDay = (date: string) => date.split('-').reverse().join('/');
