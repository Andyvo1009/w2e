import { fetchStreak } from './api';
import type { Streak } from './dto';
import { type SyncedState, useSyncedData } from './use-synced-data';

export type StreakState = SyncedState<Streak>;

export const useStreak = () => useSyncedData(fetchStreak);
