import { useQuery } from '@tanstack/react-query';

import { request } from '../../api/client';
import { useChange } from '../../api/query-client';
import type { HoldDecision, HoldPage, HoldStatus } from './dto';

export const useHolds = (status: HoldStatus, cursor: string | null) =>
  useQuery({
    queryKey: ['holds', status, cursor],
    queryFn: ({ signal }) =>
      request<HoldPage>('GET', `/holds?status=${status}${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`, { signal }),
  });

export const useDecideHold = (id: string) =>
  useChange((body: { decision: HoldDecision; note: string }) => request('POST', `/holds/${id}/decision`, { body }));
