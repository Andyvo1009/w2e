import { useFocusEffect } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { AppState } from 'react-native';

import { ApiError } from '@/api/client';

import { allowsStepSharing, fetchHealthConsent, saveHealthConsent } from './api';
import type { HealthConsent } from './dto';
import { onReconnected } from './session-changes';

const sessionError = 'Chưa thể xác nhận phiên đăng nhập. Hãy thử lại.';

function isUnauthorized(err: unknown) {
  return err instanceof ApiError && err.status === 401;
}

export type HealthConsentFeed = ReturnType<typeof useHealthConsent>;

// The user's choice about sharing steps. Loads on focus and when the app returns to the foreground
// or reconnects.
export function useHealthConsent() {
  const [consent, setConsent] = useState<HealthConsent | null>(null);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const read = useRef<AbortController | null>(null);
  const writing = useRef(false);

  const load = useCallback(async () => {
    if (writing.current) return;
    read.current?.abort();
    const controller = new AbortController();
    read.current = controller;
    setError('');
    try {
      const current = await fetchHealthConsent(controller.signal);
      if (!controller.signal.aborted) setConsent(current);
    } catch (err) {
      if (controller.signal.aborted) return;
      setConsent(null);
      setError(isUnauthorized(err) ? sessionError : 'Chưa thể tải lựa chọn chia sẻ. Hãy kiểm tra kết nối rồi thử lại.');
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

  // Returns whether the choice was saved.
  async function save(granted: boolean) {
    if (writing.current) return false;
    writing.current = true;
    read.current?.abort();
    setSaving(true);
    setError('');
    try {
      setConsent(await saveHealthConsent(granted));
      return true;
    } catch (err) {
      setConsent(null);
      setError(isUnauthorized(err) ? sessionError : 'Chưa xác nhận được lựa chọn. Hãy tải lại để kiểm tra.');
      return false;
    } finally {
      writing.current = false;
      setSaving(false);
    }
  }

  return { consent, sharing: consent !== null && allowsStepSharing(consent), error, saving, reload: () => { void load(); }, save };
}
