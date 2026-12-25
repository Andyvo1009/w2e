import { useFocusEffect } from 'expo-router';
import { useCallback, useRef, useState } from 'react';

import { ApiError, hasAPI } from '@/api/client';
import { onReconnected } from '@/features/auth/session-changes';

import { fetchMyVoucher } from './api';
import type { OwnedVoucher } from './dto';

export type MyVoucherState =
  | { status: 'loading' }
  // The voucher does not exist or belongs to someone else.
  | { status: 'gone' }
  | { status: 'error' }
  | { status: 'ready'; voucher: OwnedVoucher };

export function useMyVoucher(id: string) {
  const [state, setState] = useState<MyVoucherState>(() => ({ status: hasAPI ? 'loading' : 'error' }));
  const controller = useRef<AbortController | null>(null);

  const load = useCallback(async () => {
    if (!hasAPI) return;
    controller.current?.abort();
    const abort = new AbortController();
    controller.current = abort;
    try {
      const voucher = await fetchMyVoucher(id, abort.signal);
      if (!abort.signal.aborted) setState({ status: 'ready', voucher });
    } catch (error) {
      if (abort.signal.aborted) return;
      // Keep a code already on screen when a later refresh fails.
      setState((current) => current.status === 'ready' && !(error instanceof ApiError && error.status === 404)
        ? current
        : { status: error instanceof ApiError && error.status === 404 ? 'gone' : 'error' });
    }
  }, [id]);

  useFocusEffect(useCallback(() => {
    void load();
    const unsubscribe = onReconnected(() => { void load(); });
    return () => {
      unsubscribe();
      controller.current?.abort();
    };
  }, [load]));

  const retry = useCallback(() => {
    setState({ status: 'loading' });
    void load();
  }, [load]);
  return { state, retry };
}
