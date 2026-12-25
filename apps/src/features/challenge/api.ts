import { api } from '@/api/client';

import type { ChallengeResponse } from './dto';

export function fetchChallenge(signal?: AbortSignal) {
  return api.get<ChallengeResponse>('challenge', signal);
}
