import type { StepSource } from './step-types';

export type DayTotal = {
  date: string;
  steps: number | null;
  // Points awarded for the day, including any on hold; null before its first award.
  points: number | null;
  synced_at: string | null;
};

export type Dashboard = DayTotal & {
  earning_on_hold: boolean;
  held_points: number;
};

export type GoalDay = {
  date: string;
  // Null when nothing was synced for the day.
  steps: number | null;
  // The goal that applied on the day.
  goal: number;
  reached: boolean;
};

export type Streak = {
  // Ends today, or yesterday while today's goal is not reached yet.
  current_streak: number;
  longest_streak: number;
  today_done: boolean;
  // Today and the 6 days before it, oldest first.
  days: GoalDay[];
};

export type StepSyncRequest = {
  source: StepSource;
  device_id: string;
  days: {
    date: string;
    steps: number;
    manual_steps?: number;
    observed_at: string;
  }[];
};

// A day the API did not save. The other days in the sync still count.
export type RejectedDay = {
  date: string;
  // `counted_for_other_account`: this device already synced the day for another account.
  // `impossible_volume`: the total is over the daily limit.
  reason: string;
};

export type StepSyncResponse = {
  days: DayTotal[];
  rejected?: RejectedDay[];
};
