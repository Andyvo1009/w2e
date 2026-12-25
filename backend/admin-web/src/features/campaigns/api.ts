import { useQuery } from '@tanstack/react-query';

import { request } from '../../api/client';
import { useChange } from '../../api/query-client';
import type { Campaign, CampaignDetails, CampaignPageDTO, ImportResult, NewCampaign } from './dto';

export const useCampaigns = (page: number) =>
  useQuery({
    queryKey: ['campaigns', page],
    queryFn: ({ signal }) => request<CampaignPageDTO>('GET', `/campaigns?page=${page}`, { signal }),
  });

const pathOf = (id: string) => `/campaigns/${encodeURIComponent(id)}`;

export const useCampaign = (id: string) =>
  useQuery({
    queryKey: ['campaign', id],
    queryFn: ({ signal }) => request<Campaign>('GET', pathOf(id), { signal }),
  });

export const useCreateCampaign = () => useChange((body: NewCampaign) => request('POST', '/campaigns', { body }));

export const useUpdateCampaign = (id: string) =>
  useChange((body: CampaignDetails) => request('PUT', pathOf(id), { body }));

export const useSetActive = (id: string) =>
  useChange((active: boolean) => request('PUT', `${pathOf(id)}/active`, { body: { active } }));

/** The form holds `codes`, as text, or `file`. */
export const useImportCodes = (id: string) =>
  useChange((body: FormData) => request<ImportResult>('POST', `${pathOf(id)}/codes`, { body }));
