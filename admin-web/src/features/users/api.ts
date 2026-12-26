import { useQuery } from '@tanstack/react-query';

import { request } from '../../api/client';
import { useChange } from '../../api/query-client';
import type { Decision, User, UserSearch } from './dto';

export const useUsers = (query: string) =>
  useQuery({
    queryKey: ['users', query],
    queryFn: ({ signal }) => request<UserSearch>('GET', `/users?q=${encodeURIComponent(query)}`, { signal }),
  });

const pathOf = (id: string) => `/users/${encodeURIComponent(id)}`;

export const useUser = (id: string) =>
  useQuery({ queryKey: ['user', id], queryFn: ({ signal }) => request<User>('GET', pathOf(id), { signal }) });

export const useSetEarning = (userID: string) =>
  useChange((body: { suspended: boolean; note: string }) => request('POST', `${pathOf(userID)}/earning`, { body }));

export const useReviewFlag = (userID: string, flagID: string) =>
  useChange((body: { decision: Decision; note: string }) =>
    request('POST', `${pathOf(userID)}/step-flags/${flagID}/reviews`, { body }),
  );
