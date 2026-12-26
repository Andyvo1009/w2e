import { MutationCache, QueryCache, QueryClient, useMutation, useQueryClient } from '@tanstack/react-query';

import { ApiError } from './client';

export type SessionEnd = 'expired' | 'forbidden';

/** Data stays in memory only. onSessionEnd runs when the API stops accepting the session. */
export function createQueryClient(onSessionEnd: (reason: SessionEnd) => void): QueryClient {
  const check = (error: unknown) => {
    if (!(error instanceof ApiError)) return;
    if (error.code === 'invalid_session') onSessionEnd('expired');
    if (error.code === 'forbidden') onSessionEnd('forbidden');
  };
  return new QueryClient({
    queryCache: new QueryCache({ onError: check }),
    mutationCache: new MutationCache({
      onError: (error, _variables, _result, mutation) => {
        if (!mutation.meta?.signIn) check(error);
      },
    }),
    defaultOptions: {
      queries: {
        networkMode: 'always', // offline shows an error instead of waiting
        retry: (failures, error) => failures < 1 && error instanceof ApiError && (error.status === 0 || error.status >= 500),
      },
      // Never sent again on its own, not even once the connection is back.
      mutations: { networkMode: 'always', retry: false, gcTime: 0 },
    },
  });
}

/**
 * A change to the data. Everything on screen is read again before it counts as done,
 * because one change can show in several places.
 */
export function useChange<Variables, Result>(change: (variables: Variables) => Promise<Result>) {
  const client = useQueryClient();
  return useMutation({ mutationFn: change, onSuccess: () => client.invalidateQueries() });
}
