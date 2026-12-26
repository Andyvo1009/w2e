/** Where a challenge stands today. The API decides. */
export type ChallengeStatus = 'off' | 'stopped' | 'upcoming' | 'active' | 'finished';

/** The parts of a challenge that operators can edit. Days are YYYY-MM-DD and both count. */
export interface ChallengeDetails {
  title: string;
  first_day: string;
  last_day: string;
  target_steps: number;
  /** null is a challenge just for fun. */
  reward_points: number | null;
}

export interface Challenge extends ChallengeDetails {
  id: string;
  active: boolean;
  status: ChallengeStatus;
  /** Only the title can change now, and it can be turned off for good. */
  started: boolean;
  /** Users who reached the target for a reward. */
  rewarded_users: number;
}

export interface NewChallenge extends ChallengeDetails {
  id: string;
}

export interface ChallengePageDTO {
  challenges: Challenge[];
  next_page: number | null;
}
