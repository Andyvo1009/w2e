export type Challenge = {
  id: string;
  title: string;
  status: 'upcoming' | 'active' | 'finished';
  // Calendar days in Asia/Ho_Chi_Minh, YYYY-MM-DD. Both count.
  first_day: string;
  last_day: string;
  target_steps: number;
  // The user's accepted steps over the challenge's days.
  steps: number;
  // Stays true once the user got the reward, also when their steps are corrected later.
  reached: boolean;
  // Null for a challenge just for fun.
  reward_points: number | null;
  // Whether the reward is in the wallet. It can be on hold instead.
  reward_credited: boolean;
};

export type ChallengeResponse = {
  // The current challenge, else the next one, else the one that finished last.
  challenge: Challenge | null;
};
