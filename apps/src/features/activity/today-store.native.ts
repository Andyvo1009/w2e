import Storage from 'expo-sqlite/kv-store';

import type { DailyActivity } from './use-daily-activity';
import { vietnamDay } from './vietnam-days';

// Only the last user's last result, so signing in as someone else replaces it.
const key = 'today';

type Saved = { userID: string; activity: Omit<DailyActivity, 'syncedAt'> & { syncedAt: string } };

// The result to show until the first sync. Null when it is from another day or user.
export function readToday(userID: string): DailyActivity | null {
  try {
    const text = Storage.getItemSync(key);
    if (text === null) return null;
    const saved = JSON.parse(text) as Saved;
    const syncedAt = new Date(saved.activity.syncedAt);
    if (saved.userID !== userID || vietnamDay(syncedAt) !== vietnamDay(new Date())) return null;
    return { ...saved.activity, syncedAt };
  } catch {
    return null; // the first sync brings the result
  }
}

export function saveToday(userID: string, activity: DailyActivity): void {
  try {
    const saved: Saved = { userID, activity: { ...activity, syncedAt: activity.syncedAt.toISOString() } };
    Storage.setItemSync(key, JSON.stringify(saved));
  } catch {
    // The next opening loads it again.
  }
}

export function forgetToday(): void {
  try {
    Storage.removeItemSync(key);
  } catch {
    // It is not shown to another user or on another day.
  }
}
