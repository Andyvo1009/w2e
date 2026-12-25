import { useFocusEffect } from 'expo-router';
import { useCallback, useRef, useState } from 'react';

import { ApiError, hasAPI } from '@/api/client';
import { useAuth } from '@/features/auth/session-context';
import { fetchBalance } from '@/features/wallet/api';

import { fetchVoucher } from './api';
import type { Voucher } from './dto';

export type VoucherState =
  | { status: 'loading' }
  // The voucher ended, was withdrawn or never existed.
  | { status: 'gone' }
  | { status: 'error' }
  | { status: 'ready'; voucher: Voucher; balance: number | null };

export function useVoucher(id: string) {
  const { withAccessToken } = useAuth();
  const [state, setState] = useState<VoucherState>(() => ({ status: hasAPI ? 'loading' : 'error' }));
  const controller = useRef<AbortController | null>(null);

  const load = useCallback(async () => {
    if (!hasAPI) return;
    controller.current?.abort();
    const abort = new AbortController();
    controller.current = abort;
    try {
      const [voucher, wallet] = await Promise.all([
        withAccessToken((token) => fetchVoucher(token, id, abort.signal)),
        withAccessToken((token) => fetchBalance(token, abort.signal)).catch(() => null),
      ]);
      if (!abort.signal.aborted) setState({ status: 'ready', voucher, balance: wallet?.balance ?? null });
    } catch (error) {
      if (abort.signal.aborted) return;
      setState({ status: error instanceof ApiError && error.status === 404 ? 'gone' : 'error' });
    }
  }, [id, withAccessToken]);

  useFocusEffect(useCallback(() => {
    void load();
    return () => controller.current?.abort();
  }, [load]));

  const retry = useCallback(() => {
    setState({ status: 'loading' });
    void load();
  }, [load]);
  return { state, retry, reload: load };
}
