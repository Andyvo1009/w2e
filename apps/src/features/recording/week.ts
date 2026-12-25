import { dayLength, startOfVietnamDay, vietnamDay } from '@/features/activity/vietnam-days';

export const weekdayLabels = ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'];

// The days of the current week in Asia/Ho_Chi_Minh as YYYY-MM-DD, from Monday, and which one is today.
export function currentWeek(now: Date) {
  const today = vietnamDay(now);
  const todayIndex = (new Date(`${today}T00:00:00Z`).getUTCDay() + 6) % 7;
  const monday = startOfVietnamDay(today).getTime() - todayIndex * dayLength;
  return { days: weekdayLabels.map((_, index) => vietnamDay(new Date(monday + index * dayLength))), todayIndex };
}
