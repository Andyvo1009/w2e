import { Image } from 'expo-image';
import { StatusBar } from 'expo-status-bar';
import { useState } from 'react';
import { ActivityIndicator, Platform, Pressable, ScrollView } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/themed-text';
import { AuthAPIError, hasAuthAPI } from '@/features/auth/api';
import { EmailSignInForm } from '@/features/auth/email-sign-in-form';
import { googleUnavailableReason } from '@/features/auth/google';
import { authColors, authStyles } from '@/features/auth/screen-styles';
import { useAuth } from '@/features/auth/session-context';
import { WalkAnimation } from '@/features/auth/walk-animation';

export default function SignInScreen() {
  const { loading, recoveryMessage, restore, signIn } = useAuth();
  const [pending, setPending] = useState(false);
  const [emailMode, setEmailMode] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const emailUnavailable = Platform.OS === 'web'
    ? 'Mở ứng dụng iOS hoặc Android để đăng nhập.'
    : !hasAuthAPI ? 'Máy chủ đăng nhập chưa được cấu hình.' : null;
  const googleUnavailable = emailUnavailable ?? googleUnavailableReason;
  const busy = loading || pending;

  async function attempt(action: () => Promise<void>) {
    setPending(true);
    setError(null);
    try {
      await action();
    } catch (err) {
      setError(err instanceof AuthAPIError && err.status === 404
        ? 'Máy chủ chưa bật phương thức đăng nhập này.'
        : 'Chưa thể đăng nhập. Hãy kiểm tra kết nối rồi thử lại.');
    } finally {
      setPending(false);
    }
  }

  return (
    <SafeAreaView style={authStyles.screen}>
      <StatusBar style="dark" />
      <ScrollView contentContainerStyle={authStyles.content} keyboardShouldPersistTaps="handled">
        <ThemedText style={authStyles.brand}>walk &amp; earn.</ThemedText>
        {!emailMode && <WalkAnimation />}
        <ThemedText accessibilityRole="header" style={authStyles.heading}>
          {'Đi bộ nhiều hơn.\nNhận điều hay.'}
        </ThemedText>
        <ThemedText style={authStyles.description}>
          Mỗi bước chân hợp lệ giúp bạn tích điểm và đổi ưu đãi.
        </ThemedText>

        {emailMode ? (
          <EmailSignInForm onBack={() => setEmailMode(false)} />
        ) : (
          <>
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ disabled: busy, busy }}
              disabled={busy}
              onPress={() => {
                if (googleUnavailable) {
                  setError(googleUnavailable);
                  return;
                }
                void attempt(signIn);
              }}
              style={({ pressed }) => [authStyles.button, authStyles.googleButton, (pressed || busy) && authStyles.disabled]}>
              <Image
                accessible={false}
                source={require('@/assets/images/google-sign-in.png')}
                style={authStyles.googleIcon}
                contentFit="contain"
              />
              <ThemedText type="small" style={authStyles.googleText}>Tiếp tục với Google</ThemedText>
              {busy && <ActivityIndicator accessibilityLabel="Đang đăng nhập" color={authColors.primary} />}
            </Pressable>

            <Pressable
              accessibilityRole="button"
              accessibilityState={{ disabled: pending }}
              disabled={pending}
              onPress={() => {
                setError(emailUnavailable);
                if (!emailUnavailable) setEmailMode(true);
              }}
              style={({ pressed }) => [
                authStyles.button,
                authStyles.emailButton,
                pressed && authStyles.emailPressed,
                pending && authStyles.emailDisabled,
              ]}>
              <ThemedText type="smallBold" style={[authStyles.emailButtonText, pending && authStyles.emailDisabledText]}>
                Tiếp tục với email
              </ThemedText>
            </Pressable>

            {(error || recoveryMessage) && (
              <ThemedText accessibilityRole="alert" type="small" style={authStyles.error}>
                {error ?? recoveryMessage}
              </ThemedText>
            )}
            {recoveryMessage && !emailUnavailable && (
              <Pressable accessibilityRole="button" disabled={pending} onPress={() => void attempt(restore)}>
                <ThemedText type="smallBold" style={authStyles.link}>Thử lại phiên đăng nhập</ThemedText>
              </Pressable>
            )}
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}
