import type { ImageProps } from 'expo-image';

import { useSampleActivity } from './sample-activity';

export type NextReward = {
  title: string;
  partner: string;
  cost: number;
  image: ImageProps['source'];
};

export type DailyActivity = {
  steps: number;
  pointsEarned: number;
  balance: number;
  syncedAt: Date;
  source: 'Apple Health' | 'Health Connect';
  nextReward: NextReward | null;
};

export type DailyActivityState =
  | { status: 'loading' }
  | { status: 'unavailable' }
  | { status: 'permission' }
  | { status: 'error' }
  // `stale` means the last sync failed and `activity` holds the previous result.
  | { status: 'ready'; activity: DailyActivity; stale: boolean };

export type DailyActivityFeed = {
  state: DailyActivityState;
  refreshing: boolean;
  refresh: () => void;
  connect: () => void;
};

function useUnavailableActivity(): DailyActivityFeed {
  return { state: { status: 'unavailable' }, refreshing: false, refresh: () => {}, connect: () => {} };
}

// Step sync, points and wallet APIs do not exist yet. Development builds show sample
// data; release builds never present sample numbers as real activity.
export const useDailyActivity: () => DailyActivityFeed = __DEV__ ? useSampleActivity : useUnavailableActivity;
