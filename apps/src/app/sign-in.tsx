import { Image } from 'expo-image';
import { Stack, useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, useWindowDimensions, View } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/themed-text';
import { AuthAPIError } from '@/features/auth/api';
import { authUnavailableReason } from '@/features/auth/availability';
import { googleUnavailableReason } from '@/features/auth/google';
import { useAuth } from '@/features/auth/session-context';
import { controlStyles, textStyles } from '@/styles/components';
import { screenStyles } from '@/styles/screens';
import { palette, size } from '@/styles/tokens';

export default function SignInScreen() {
  const { loading, recoveryMessage, accountDeleted, restore, signIn } = useAuth();
  const [pending, setPending] = useState(false);
  const [lightStatusBar, setLightStatusBar] = useState(true);
  const { top } = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const heroHeight = size.welcomeImageHeight + top;
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const googleUnavailable = authUnavailableReason ?? googleUnavailableReason;
  const busy = loading || pending;
  const statusBarStyle = lightStatusBar && width <= size.contentWidth ? 'light' : 'dark';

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
    <SafeAreaView edges={['bottom']} style={screenStyles.screen}>
      <Stack.Screen options={{ statusBarStyle }} />
      <StatusBar style={statusBarStyle} />
      <ScrollView
        contentInsetAdjustmentBehavior="never"
        keyboardShouldPersistTaps="handled"
        scrollEventThrottle={16}
        onScroll={({ nativeEvent }) => setLightStatusBar(nativeEvent.contentOffset.y < heroHeight / 2)}>
        <Image
          accessible={false}
          source={require('@/assets/images/walking-signin.png')}
          style={[screenStyles.welcomeImage, { height: heroHeight }]}
          contentFit="cover"
        />
        <SafeAreaView edges={['left', 'right']} style={screenStyles.content}>
          <View style={screenStyles.welcomeIntro}>
            <ThemedText accessibilityRole="header" type="welcomeTitle">
              {'Đi bộ hôm nay.\nCà phê ngày mai'}
            </ThemedText>
            <ThemedText style={textStyles.secondary}>
              Tích điểm từ những bước chân hợp lệ và đổi voucher cà phê, ăn uống và đời sống quanh bạn.
            </ThemedText>
          </View>

          <View style={screenStyles.voucherPreview}>
            <Image
              accessible={false}
              source={require('@/assets/images/welcome-coffee.jpg')}
              style={screenStyles.voucherImage}
              contentFit="cover"
            />
            <View style={screenStyles.voucherCopy}>
              <ThemedText type="caption" style={textStyles.secondary}>Voucher cà phê mẫu</ThemedText>
              <ThemedText type="emphasis">Giảm 30.000đ</ThemedText>
              <ThemedText type="caption" style={textStyles.secondary}>1.000 điểm · Minh họa</ThemedText>
            </View>
          </View>
          <View style={screenStyles.welcomeActions}>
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
                setError(authUnavailableReason);
                if (!authUnavailableReason) router.push('/email-sign-in');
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
          </View>

          {accountDeleted && (
            <ThemedText accessibilityLiveRegion="polite" type="smallBold">Tài khoản của bạn đã được xóa.</ThemedText>
          )}
          {(error || recoveryMessage) && (
            <ThemedText accessibilityRole="alert" type="small" style={textStyles.error}>
              {error ?? recoveryMessage}
            </ThemedText>
          )}
          {recoveryMessage && !authUnavailableReason && (
            <Pressable accessibilityRole="button" disabled={pending} onPress={() => void attempt(restore)} style={controlStyles.textAction}>
              <ThemedText type="smallBold">Thử lại phiên đăng nhập</ThemedText>
            </Pressable>
          )}
        </SafeAreaView>
      </ScrollView>
    </SafeAreaView>
  );
}
