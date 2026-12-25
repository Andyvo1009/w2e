import { type SyncedState, useSyncedData } from '@/features/activity/use-synced-data';

import { fetchChallenge } from './api';
import type { ChallengeResponse } from './dto';

export type ChallengeState = SyncedState<ChallengeResponse>;

export const useChallenge = () => useSyncedData(fetchChallenge);
