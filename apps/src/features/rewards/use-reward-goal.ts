import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';

import { ApiError } from '@/api/client';
import { onReconnected } from '@/features/auth/session-changes';
import { useAuth } from '@/features/auth/session-context';
import { onWalletChanged } from '@/features/wallet/wallet-changes';

import { fetchVoucher } from './api';
import type { Voucher } from './dto';
import { limitReached } from './format';
import { readRewardGoal, writeRewardGoal } from './reward-goal-store';

// Whether this voucher is the one the user is saving for. Null until it is known.
export function useIsRewardGoal(voucherID: string) {
  const { session } = useAuth();
  const userID = session?.user.id;
  const [chosen, setChosen] = useState<boolean | null>(null);

  useFocusEffect(useCallback(() => {
    if (!userID) return;
    let current = true;
    readRewardGoal(userID).then(
      (goal) => { if (current) setChosen(goal === voucherID); },
      () => { if (current) setChosen(false); },
    );
    return () => { current = false; };
  }, [userID, voucherID]));

  async function choose(next: boolean) {
    if (!userID) return;
    await writeRewardGoal(userID, next ? voucherID : null);
    setChosen(next);
  }
  return { chosen, choose };
}

export type RewardGoalState =
  | { status: 'loading' }
  | { status: 'none' }
  | { status: 'error' }
  | { status: 'ready'; voucher: Voucher };

// Loads the chosen voucher each time the screen is focused, when the app reconnects and after a
// step sync.
export function useRewardGoal(): RewardGoalState {
  const { session } = useAuth();
  const userID = session?.user.id;
  const [state, setState] = useState<RewardGoalState>({ status: 'loading' });

  useFocusEffect(useCallback(() => {
    if (!userID) return;
    const abort = new AbortController();
    const load = async () => {
      const id = await readRewardGoal(userID);
      if (abort.signal.aborted) return;
      if (id === null) {
        setState({ status: 'none' });
        return;
      }
      try {
        const voucher = await fetchVoucher(id, abort.signal);
        if (abort.signal.aborted) return;
        // The user has no redemptions left, so there is nothing to save for.
        if (limitReached(voucher)) {
          await writeRewardGoal(userID, null);
          setState({ status: 'none' });
          return;
        }
        setState({ status: 'ready', voucher });
      } catch (error) {
        if (abort.signal.aborted) return;
        // The campaign ended, so there is nothing left to save for.
        if (error instanceof ApiError && error.status === 404) {
          await writeRewardGoal(userID, null);
          setState({ status: 'none' });
          return;
        }
        // Keep the voucher already on screen when only a refresh fails.
        setState((current) => current.status === 'ready' && current.voucher.id === id ? current : { status: 'error' });
      }
    };
    const start = () => {
      load().catch(() => { if (!abort.signal.aborted) setState({ status: 'error' }); });
    };
    start();
    const unsubscribe = onReconnected(start);
    const stopWatching = onWalletChanged(start); // a step sync can also unlock the voucher
    return () => {
      unsubscribe();
      stopWatching();
      abort.abort();
    };
  }, [userID]));

  return state;
}
