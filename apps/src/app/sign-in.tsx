import { Image } from 'expo-image';
import { StatusBar } from 'expo-status-bar';
import { useState } from 'react';
import { ActivityIndicator, Platform, Pressable, ScrollView } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/themed-text';
import { AuthAPIError, hasAuthAPI } from '@/features/auth/api';
import { EmailSignInForm } from '@/features/auth/email-sign-in-form';
import { googleUnavailableReason } from '@/features/auth/google';
import { useAuth } from '@/features/auth/session-context';
import { WalkAnimation } from '@/features/auth/walk-animation';
import { controlStyles, textStyles } from '@/styles/components';
import { screenStyles } from '@/styles/screens';
import { palette } from '@/styles/tokens';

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
    <SafeAreaView style={screenStyles.screen}>
      <StatusBar style="dark" />
      <ScrollView contentContainerStyle={[screenStyles.content, screenStyles.welcome]} keyboardShouldPersistTaps="handled">
        <ThemedText type="smallBold">walk &amp; earn.</ThemedText>
        {!emailMode && <WalkAnimation />}
        <ThemedText accessibilityRole="header" type="title">
          {'Đi bộ hôm nay.\nCà phê ngày mai.'}
        </ThemedText>
        <ThemedText style={textStyles.secondary}>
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
              style={({ pressed }) => [controlStyles.button, controlStyles.google, (pressed || busy) && controlStyles.pressed]}>
              <Image
                accessible={false}
                source={require('@/assets/images/google-sign-in.png')}
                style={controlStyles.googleIcon}
                contentFit="contain"
              />
              <ThemedText type="small" style={controlStyles.googleText}>Tiếp tục với Google</ThemedText>
              {busy && <ActivityIndicator accessibilityLabel="Đang đăng nhập" color={palette.forest} />}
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
                controlStyles.button,
                controlStyles.secondary,
                pressed && controlStyles.pressed,
                pending && controlStyles.disabled,
              ]}>
              <ThemedText type="smallBold" style={[controlStyles.buttonText, pending && textStyles.secondary]}>
                Tiếp tục với email
              </ThemedText>
            </Pressable>

            {(error || recoveryMessage) && (
              <ThemedText accessibilityRole="alert" type="small" style={textStyles.error}>
                {error ?? recoveryMessage}
              </ThemedText>
            )}
            {recoveryMessage && !emailUnavailable && (
              <Pressable accessibilityRole="button" disabled={pending} onPress={() => void attempt(restore)} style={controlStyles.textAction}>
                <ThemedText type="smallBold">Thử lại phiên đăng nhập</ThemedText>
              </Pressable>
            )}
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}
