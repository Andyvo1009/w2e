import type { Flag } from '../users/dto';

export type HoldStatus = 'open' | 'decided';

export type HoldDecision = 'approved' | 'rejected';

/** A day whose points wait, or waited, for an operator. */
export interface Hold {
  id: string;
  user_id: string;
  email: string;
  /** YYYY-MM-DD */
  date: string;
  steps: number;
  /** The day's points on hold, or that were on hold when it was decided. */
  points: number;
  /** Challenge rewards on hold that count this day. */
  reward_points: number;
  /** Why the day is on hold. */
  flags: Flag[];
  created_at: string;
  /** When the points are added if nobody decides. */
  release_at: string;
  /** operator_id is null when the points were released automatically. */
  decision: { decision: HoldDecision; operator_id: string | null; note: string; created_at: string } | null;
}

export interface HoldPage {
  holds: Hold[];
  next_cursor: string | null;
}
