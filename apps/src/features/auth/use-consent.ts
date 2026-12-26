import { useIsFocused } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';

import { ApiError } from '@/api/client';
import { haptics } from '@/components/haptics';

import type { Consent } from './dto';
import { onReconnected } from './session-changes';

const sessionError = 'Chưa thể xác nhận phiên đăng nhập. Hãy thử lại.';

function isUnauthorized(err: unknown) {
  return err instanceof ApiError && err.status === 401;
}

// How to read and save one choice. Keep it the same between renders, because a new one loads again.
type Choice = {
  fetch: (signal: AbortSignal) => Promise<Consent>;
  save: (granted: boolean) => Promise<Consent>;
  loadError: string;
};

// A choice about the user's data. Loads on focus and when the app returns to the foreground
// or reconnects.
export function useConsent(choice: Choice) {
  const focused = useIsFocused();
  const [consent, setConsent] = useState<Consent | null>(null);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const read = useRef<AbortController | null>(null);
  const writing = useRef(false);

  const load = useCallback(() => {
    if (writing.current) return;
    read.current?.abort();
    const controller = new AbortController();
    read.current = controller;
    choice.fetch(controller.signal).then((current) => {
      if (controller.signal.aborted) return;
      setConsent(current);
      setError('');
    }, (err: unknown) => {
      if (controller.signal.aborted) return;
      setConsent(null);
      setError(isUnauthorized(err) ? sessionError : choice.loadError);
    });
  }, [choice]);

  // Not useFocusEffect: the router does not report focus for the first screen after a sign-in.
  useEffect(() => {
    if (!focused) return;
    load();
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') load();
    });
    const unsubscribe = onReconnected(load);
    return () => {
      read.current?.abort();
      subscription.remove();
      unsubscribe();
    };
  }, [focused, load]);

  // Returns whether the choice was saved.
  async function save(granted: boolean) {
    if (writing.current) return false;
    writing.current = true;
    read.current?.abort();
    setSaving(true);
    setError('');
    try {
      setConsent(await choice.save(granted));
      return true;
    } catch (err) {
      haptics.failed();
      setConsent(null);
      setError(isUnauthorized(err) ? sessionError : 'Chưa xác nhận được lựa chọn. Hãy tải lại để kiểm tra.');
      return false;
    } finally {
      writing.current = false;
      setSaving(false);
    }
  }

  function reload() {
    setError('');
    load();
  }

  return { consent, error, saving, reload, save };
}
