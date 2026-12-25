import { useFocusEffect } from 'expo-router';
import { useCallback, useRef, useState } from 'react';

import { ApiError, hasAPI } from '@/api/client';
import { onReconnected } from '@/features/auth/session-changes';
import { fetchBalance } from '@/features/wallet/api';
import { onWalletChanged } from '@/features/wallet/wallet-changes';

import { fetchVoucher } from './api';
import type { Voucher } from './dto';

export type VoucherState =
  | { status: 'loading' }
  // The voucher ended, was withdrawn or never existed.
  | { status: 'gone' }
  | { status: 'error' }
  | { status: 'ready'; voucher: Voucher; balance: number | null };

export function useVoucher(id: string) {
  const [state, setState] = useState<VoucherState>(() => ({ status: hasAPI ? 'loading' : 'error' }));
  const controller = useRef<AbortController | null>(null);

  const load = useCallback(async () => {
    if (!hasAPI) return;
    controller.current?.abort();
    const abort = new AbortController();
    controller.current = abort;
    try {
      const [voucher, wallet] = await Promise.all([
        fetchVoucher(id, abort.signal),
        fetchBalance(abort.signal).catch(() => null),
      ]);
      if (!abort.signal.aborted) setState({ status: 'ready', voucher, balance: wallet?.balance ?? null });
    } catch (error) {
      if (abort.signal.aborted) return;
      setState({ status: error instanceof ApiError && error.status === 404 ? 'gone' : 'error' });
    }
  }, [id]);

  useFocusEffect(useCallback(() => {
    void load();
    const unsubscribe = onReconnected(() => { void load(); });
    const stopWatching = onWalletChanged(() => { void load(); }); // a step sync can also unlock it
    return () => {
      unsubscribe();
      stopWatching();
      controller.current?.abort();
    };
  }, [load]));

  const retry = useCallback(() => {
    setState({ status: 'loading' });
    void load();
  }, [load]);
  return { state, retry, reload: load };
}
