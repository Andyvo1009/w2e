// Vietnam is UTC+7 all year, so every earning day is exactly 24 hours long.
const offset = 7 * 60 * 60 * 1000;
export const dayLength = 24 * 60 * 60 * 1000;

// Returns the day as YYYY-MM-DD in Asia/Ho_Chi_Minh.
export function vietnamDay(date: Date) {
  return new Date(date.getTime() + offset).toISOString().slice(0, 10);
}

export function startOfVietnamDay(day: string) {
  return new Date(`${day}T00:00:00+07:00`);
}

// Lists today and the days before it, newest first.
export function recentVietnamDays(now: Date, count: number) {
  return Array.from({ length: count }, (_, index) => vietnamDay(new Date(now.getTime() - index * dayLength)));
}
