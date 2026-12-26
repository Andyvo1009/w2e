import type { DailyActivity } from './use-daily-activity';

// Web keeps nothing. iOS and Android use today-store.native.ts.

export function readToday(userID: string): DailyActivity | null {
  void userID;
  return null;
}

export function saveToday(userID: string, activity: DailyActivity): void {
  void userID;
  void activity;
}

export function forgetToday(): void {}
