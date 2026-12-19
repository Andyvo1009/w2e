import { StatusBar } from 'expo-status-bar';
import { useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/themed-text';
import { hasAuthAPI } from '@/features/auth/api';
import { googleUnavailableReason } from '@/features/auth/google';
import { authColors, authStyles } from '@/features/auth/screen-styles';
import { useAuth } from '@/features/auth/session-context';

export default function SignInScreen() {
  const { loading, recoveryMessage, restore, signIn } = useAuth();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const unavailable = googleUnavailableReason ?? (!hasAuthAPI ? 'Máy chủ đăng nhập chưa được cấu hình.' : null);

  async function attempt(action: () => Promise<void>) {
    setPending(true);
    setError(null);
    try {
      await action();
    } catch {
      setError('Chưa thể đăng nhập. Hãy kiểm tra kết nối rồi thử lại.');
    } finally {
      setPending(false);
    }
  }

  return (
    <SafeAreaView style={authStyles.screen}>
      <StatusBar style="dark" />
      <ScrollView contentContainerStyle={authStyles.content}>
        <ThemedText style={authStyles.brand}>walk &amp; earn.</ThemedText>
        <ThemedText accessibilityRole="header" style={authStyles.heading}>
          {'Đi bộ nhiều hơn.\nNhận điều hay.'}
        </ThemedText>
        <ThemedText style={authStyles.description}>
          Mỗi bước chân hợp lệ giúp bạn tích điểm và đổi ưu đãi.
        </ThemedText>

        <Pressable
          accessibilityRole="button"
          accessibilityState={{ disabled: loading || pending || !!unavailable, busy: loading || pending }}
          disabled={loading || pending || !!unavailable}
          onPress={() => void attempt(signIn)}
          style={({ pressed }) => [authStyles.button, (pressed || !!unavailable) && authStyles.disabled]}>
          {loading || pending ? (
            <ActivityIndicator accessibilityLabel="Đang đăng nhập" color={authColors.onPrimary} />
          ) : (
            <ThemedText type="smallBold" style={authStyles.buttonText}>Tiếp tục với Google</ThemedText>
          )}
        </Pressable>

        {unavailable && <ThemedText type="small" style={authStyles.description}>{unavailable}</ThemedText>}
        {(error || recoveryMessage) && (
          <ThemedText accessibilityRole="alert" type="small" style={authStyles.error}>
            {error ?? recoveryMessage}
          </ThemedText>
        )}
        {recoveryMessage && !unavailable && (
          <Pressable accessibilityRole="button" disabled={pending} onPress={() => void attempt(restore)}>
            <ThemedText type="smallBold" style={authStyles.link}>Thử lại phiên đăng nhập</ThemedText>
          </Pressable>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}
