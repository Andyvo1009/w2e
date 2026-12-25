import { randomUUID } from 'expo-crypto';
import { useFocusEffect, useNavigation } from 'expo-router';
import { useCallback, useRef, useState } from 'react';

import { ApiError } from '@/api/client';
import { haptics } from '@/components/haptics';
import { useAuth } from '@/features/auth/session-context';

import { redeemVoucher } from './api';

export type RedeemState =
  | { status: 'idle' }
  | { status: 'sending' }
  // The API answered that nothing was redeemed.
  | { status: 'refused'; code?: string }
  // The voucher may or may not have been redeemed. Only the same request can tell.
  | { status: 'unconfirmed'; tooFast: boolean }
  | { status: 'redeemed'; redemptionID: string };

type Attempt = { price: number; key: string; redemptionID?: string };

// Confirmed redemptions whose code has not been shown yet. They outlive the screen, so
// leaving it after a lost response and coming back cannot spend the points twice.
const attempts = new Map<string, Attempt>();

function restoreState(attempt?: Attempt): RedeemState {
  if (!attempt) return { status: 'idle' };
  if (attempt.redemptionID) return { status: 'redeemed', redemptionID: attempt.redemptionID };
  return { status: 'unconfirmed', tooFast: false };
}

const refusals = [400, 404, 409];

type Options = { onRedeemed: (redemptionID: string) => void; onRefused: () => void };
export type Redeem = ReturnType<typeof useRedeem>;

export function useRedeem(voucherID: string, { onRedeemed, onRefused }: Options) {
  const { session } = useAuth();
  const navigation = useNavigation();
  const attemptID = `${session?.user.id}/${voucherID}`;
  const [state, setState] = useState<RedeemState>(() => restoreState(attempts.get(attemptID)));
  const sending = useRef(false);

  async function send(attempt: Attempt) {
    if (sending.current) return;
    sending.current = true;
    setState({ status: 'sending' });
    try {
      const { id } = await redeemVoucher(voucherID, attempt.price, attempt.key);
      attempt.redemptionID = id;
      setState({ status: 'redeemed', redemptionID: id });
    } catch (error) {
      const refused = error instanceof ApiError && refusals.includes(error.status);
      // The user may have left this screen while waiting.
      if (navigation.isFocused()) (refused ? haptics.refused : haptics.failed)();
      if (refused) {
        attempts.delete(attemptID);
        setState({ status: 'refused', code: error.code });
        onRefused();
      } else {
        setState({ status: 'unconfirmed', tooFast: error instanceof ApiError && error.status === 429 });
      }
    } finally {
      sending.current = false;
    }
  }

  // Starts the redemption the user just confirmed, at the price they saw.
  function confirm(price: number) {
    if (sending.current) return;
    const attempt = { price, key: randomUUID() };
    attempts.set(attemptID, attempt);
    void send(attempt);
  }

  // Repeats an unconfirmed redemption unchanged, so it needs no new confirmation.
  function retry() {
    const attempt = attempts.get(attemptID);
    if (attempt) void send(attempt);
  }

  // Waits for focus, so a slow response does not pull the user out of another tab.
  useFocusEffect(useCallback(() => {
    if (state.status !== 'redeemed') return;
    attempts.delete(attemptID);
    setState({ status: 'idle' });
    haptics.success();
    onRedeemed(state.redemptionID);
  }, [attemptID, onRedeemed, state]));

  return { state, confirm, retry };
}
