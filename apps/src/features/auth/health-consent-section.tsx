import { useFocusEffect } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { AppState, Platform, Pressable, View } from 'react-native';

import { ApiError } from '@/api/client';
import { ThemedText } from '@/components/themed-text';
import { controlStyles, textStyles } from '@/styles/components';
import { screenStyles } from '@/styles/screens';

import { allowsStepSharing, fetchHealthConsent, saveHealthConsent } from './api';
import type { HealthConsent } from './dto';
import { useAuth } from './session-context';

const source = Platform.OS === 'ios' ? 'Apple Sức khỏe' : Platform.OS === 'android' ? 'Health Connect' : 'thiết bị của bạn';

const statusLabel: Record<HealthConsent['status'], string> = {
  not_set: 'Bạn chưa chọn có chia sẻ số bước hay không.',
  granted: 'Đã lưu đồng ý chia sẻ số bước.',
  denied: 'Bạn đã chọn không chia sẻ số bước.',
  revoked: 'Bạn đã rút lại đồng ý chia sẻ số bước.',
};

const sessionError = 'Chưa thể xác nhận phiên đăng nhập. Hãy thử lại.';

function isUnauthorized(err: unknown) {
  return err instanceof ApiError && err.status === 401;
}

export function HealthConsentSection({ disabled }: { disabled: boolean }) {
  // Refreshes the session once on a 401 and retries; a revoked session signs out.
  const { withAccessToken } = useAuth();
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
      const current = await withAccessToken((token) => fetchHealthConsent(token, controller.signal));
      if (!controller.signal.aborted) setConsent(current);
    } catch (err) {
      if (controller.signal.aborted) return;
      setConsent(null);
      setError(isUnauthorized(err) ? sessionError : 'Chưa thể tải lựa chọn chia sẻ. Hãy kiểm tra kết nối rồi thử lại.');
    }
  }, [withAccessToken]);

  useFocusEffect(useCallback(() => {
    void load();
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') void load();
    });
    return () => {
      read.current?.abort();
      subscription.remove();
    };
  }, [load]));

  async function save(granted: boolean) {
    if (writing.current) return;
    writing.current = true;
    read.current?.abort();
    setSaving(true);
    setError('');
    try {
      setConsent(await withAccessToken((token) => saveHealthConsent(token, granted)));
    } catch (err) {
      setConsent(null);
      setError(isUnauthorized(err) ? sessionError : 'Chưa xác nhận được lựa chọn. Hãy tải lại để kiểm tra.');
    } finally {
      writing.current = false;
      setSaving(false);
    }
  }

  const blocked = disabled || saving;
  const granted = consent?.status === 'granted';
  const current = consent !== null && allowsStepSharing(consent);
  const label = consent && granted && !current
    ? 'Nội dung đồng ý đã được cập nhật. Hãy đồng ý lại để tiếp tục đồng bộ số bước.'
    : consent && statusLabel[consent.status];

  return (
    <View style={[screenStyles.card, screenStyles.field]}>
      <ThemedText type="emphasis" accessibilityRole="header">Dữ liệu bước chân</ThemedText>
      <ThemedText type="small">
        Walk &amp; Earn xin phép dùng số bước từ {source} để tính tiến độ mục tiêu và điểm thưởng.
        Bạn có thể từ chối hoặc rút lại đồng ý bất cứ lúc nào.
      </ThemedText>
      <ThemedText type="small" style={textStyles.secondary}>
        Ứng dụng lưu lựa chọn của bạn. Sau khi đồng ý, hãy mở Hôm nay để kết nối dữ liệu bước chân.
      </ThemedText>
      {!error && (
        <ThemedText type="smallBold" accessibilityLiveRegion="polite">
          {saving ? 'Đang lưu lựa chọn…' : label || 'Đang tải lựa chọn…'}
        </ThemedText>
      )}
      {error !== '' && (
        <>
          <ThemedText accessibilityRole="alert" type="small" style={textStyles.error}>{error}</ThemedText>
          <Pressable accessibilityRole="button" disabled={blocked} onPress={() => void load()} style={controlStyles.textAction}>
            <ThemedText type="smallBold">Tải lại lựa chọn</ThemedText>
          </Pressable>
        </>
      )}
      {consent && !current && (
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ disabled: blocked, busy: saving }}
          disabled={blocked}
          onPress={() => void save(true)}
          style={({ pressed }) => [controlStyles.button, controlStyles.primary, blocked && controlStyles.disabled, pressed && controlStyles.pressed]}>
          <ThemedText type="smallBold" style={controlStyles.buttonText}>Đồng ý chia sẻ số bước</ThemedText>
        </Pressable>
      )}
      {consent && (granted || consent.status === 'not_set') && (
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ disabled: blocked, busy: saving }}
          disabled={blocked}
          onPress={() => void save(false)}
          style={({ pressed }) => [controlStyles.textAction, (pressed || blocked) && controlStyles.pressed]}>
          <ThemedText type="smallBold">{granted ? 'Rút lại đồng ý' : 'Không đồng ý'}</ThemedText>
        </Pressable>
      )}
    </View>
  );
}
