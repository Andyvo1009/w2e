import { useFocusEffect } from 'expo-router';
import { useCallback } from 'react';
import { AppState } from 'react-native';

import { haptics } from '@/components/haptics';
import { useAuth } from '@/features/auth/session-context';

import { claimGoalReached } from './goal-reached-store';
import type { DailyActivityState } from './use-daily-activity';
import { vietnamDay } from './vietnam-days';

// Plays once a day, when the user sees that today's steps reached the goal.
export function useGoalReached(state: DailyActivityState, goal: number | null) {
  const { session } = useAuth();
  const userID = session?.user.id;
  const reached = state.status === 'ready' && goal !== null && state.activity.steps >= goal;
  // The steps shown can be from yesterday until the next sync.
  const day = reached ? vietnamDay(state.activity.syncedAt) : null;

  useFocusEffect(useCallback(() => {
    if (!userID || day === null) return;
    const celebrate = () => {
      if (AppState.currentState !== 'active' || day !== vietnamDay(new Date())) return;
      try {
        if (claimGoalReached(userID, day)) haptics.success();
      } catch {
        // Without the saved day it could play again and again, so it does not play.
      }
    };
    celebrate();
    const subscription = AppState.addEventListener('change', celebrate);
    return () => subscription.remove();
  }, [userID, day]));
}
