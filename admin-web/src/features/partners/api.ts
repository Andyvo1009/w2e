import { useQuery } from '@tanstack/react-query';

import { request } from '../../api/client';
import { useChange } from '../../api/query-client';
import type { Partner } from './dto';

export const usePartners = () =>
  useQuery({
    queryKey: ['partners'],
    queryFn: async ({ signal }) => (await request<{ partners: Partner[] }>('GET', '/partners', { signal })).partners,
  });

export const useCreatePartner = () =>
  useChange((body: { id: string; name: string }) => request('POST', '/partners', { body }));

export const useRenamePartner = () =>
  useChange(({ id, name }: { id: string; name: string }) => request('PUT', `/partners/${id}`, { body: { name } }));
