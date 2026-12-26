import { useQuery } from '@tanstack/react-query';

import { request } from '../../api/client';
import { useChange } from '../../api/query-client';
import type { Challenge, ChallengeDetails, ChallengePageDTO, NewChallenge } from './dto';

export const useChallenges = (page: number) =>
  useQuery({
    queryKey: ['challenges', page],
    queryFn: ({ signal }) => request<ChallengePageDTO>('GET', `/challenges?page=${page}`, { signal }),
  });

const pathOf = (id: string) => `/challenges/${encodeURIComponent(id)}`;

export const useChallenge = (id: string) =>
  useQuery({
    queryKey: ['challenge', id],
    queryFn: ({ signal }) => request<Challenge>('GET', pathOf(id), { signal }),
  });

export const useCreateChallenge = () => useChange((body: NewChallenge) => request('POST', '/challenges', { body }));

export const useUpdateChallenge = (id: string) =>
  useChange((body: ChallengeDetails) => request('PUT', pathOf(id), { body }));

export const useSetChallengeActive = (id: string) =>
  useChange((active: boolean) => request('PUT', `${pathOf(id)}/active`, { body: { active } }));
