import { useFocusEffect } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { AppState } from 'react-native';

import { ApiError } from '@/api/client';

import { fetchSignInMethods } from './api';
import type { SignInMethods, SignInProvider } from './dto';
import { onReconnected } from './session-changes';

export type SignInMethodsFeed = ReturnType<typeof useSignInMethods>;

// The ways to sign in to this account. Loads on focus and when the app returns to the
// foreground or reconnects.
export function useSignInMethods() {
  const [methods, setMethods] = useState<SignInMethods | null>(null);
  const [failed, setFailed] = useState(false);
  const read = useRef<AbortController | null>(null);
  const adding = useRef(false);

  const load = useCallback(async () => {
    if (adding.current) return;
    read.current?.abort();
    const controller = new AbortController();
    read.current = controller;
    setFailed(false);
    try {
      const current = await fetchSignInMethods(controller.signal);
      if (!controller.signal.aborted) setMethods(current);
    } catch {
      // Methods that were loaded before stay on the screen.
      if (!controller.signal.aborted) setFailed(true);
    }
  }, []);

  useFocusEffect(useCallback(() => {
    void load();
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') void load();
    });
    const unsubscribe = onReconnected(() => { void load(); });
    return () => {
      read.current?.abort();
      subscription.remove();
      unsubscribe();
    };
  }, [load]));

  // Returns whether the method was added. `request` returns null when the user cancels.
  async function add(provider: SignInProvider, request: () => Promise<SignInMethods | null>) {
    if (adding.current) return false;
    adding.current = true;
    read.current?.abort();
    try {
      let next: SignInMethods | null;
      try {
        next = await request();
      } catch (error) {
        if (error instanceof ApiError && error.status < 500) throw error;
        // The API may have added the method although its answer was lost.
        next = await fetchSignInMethods().catch(() => null);
        if (!next?.linked.some((method) => method.provider === provider)) throw error;
      }
      if (next) setMethods(next);
      return next !== null;
    } finally {
      adding.current = false;
    }
  }

  return { methods, failed, reload: () => { void load(); }, add };
}
