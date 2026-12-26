import { useQuery } from '@tanstack/react-query';

import { request } from '../../api/client';
import type { Report } from './dto';

/** from and to are YYYY-MM-DD dates in Vietnam, or empty for no limit. */
export const useReport = (from: string, to: string) =>
  useQuery({
    queryKey: ['report', from, to],
    queryFn: ({ signal }) => request<Report>('GET', `/analytics?${new URLSearchParams({ from, to })}`, { signal }),
  });
