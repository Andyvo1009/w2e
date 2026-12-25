import { Image } from 'expo-image';
import { Stack, useRouter } from 'expo-router';
import { useState } from 'react';
import { ScrollView, View } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

import { ApiError } from '@/api/client';
import { Button, TextAction } from '@/components/button';
import { haptics } from '@/components/haptics';
import { PhotoStatusBar, usePhotoStatusBar } from '@/components/photo-status-bar';
import { ThemedText } from '@/components/themed-text';
import { AppleButton } from '@/features/auth/apple-button';
import { authUnavailableReason } from '@/features/auth/availability';
import { googleUnavailableReason } from '@/features/auth/google';
import { useAuth } from '@/features/auth/session-context';
import { LegalLinks } from '@/features/support/legal';
import { controlStyles, textStyles } from '@/styles/components';
import { screenStyles } from '@/styles/screens';
import { size } from '@/styles/tokens';

export default function SignInScreen() {
  const { loading, recoveryMessage, accountDeleted, restore, signIn, signInWithApple } = useAuth();
  const [pending, setPending] = useState(false);
  const { top } = useSafeAreaInsets();
  const heroHeight = size.welcomeHero + top;
  const { overPhoto, onScroll } = usePhotoStatusBar(heroHeight);
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const googleUnavailable = authUnavailableReason ?? googleUnavailableReason;
  const busy = loading || pending;

  async function attempt(action: () => Promise<void>) {
    setPending(true);
    setError(null);
    try {
      await action();
    } catch (err) {
      haptics.failed();
      setError(err instanceof ApiError && err.status === 404
        ? 'Máy chủ chưa bật phương thức đăng nhập này.'
        : 'Chưa thể đăng nhập. Hãy kiểm tra kết nối rồi thử lại.');
    } finally {
      setPending(false);
    }
  }

  return (
    <View style={screenStyles.screen}>
      <Stack.Screen options={{ statusBarStyle: overPhoto ? 'light' : 'dark' }} />
      <ScrollView contentInsetAdjustmentBehavior="never" scrollEventThrottle={16} onScroll={onScroll}>
        <Image
          accessible={false}
          source={require('@/assets/images/walking-signin.png')}
          style={[screenStyles.welcomeImage, { height: heroHeight }]}
          contentFit="cover"
        />
        <SafeAreaView edges={['left', 'right', 'bottom']} style={screenStyles.content}>
          <View style={screenStyles.spaced}>
            <ThemedText accessibilityRole="header" type="welcomeTitle">
              {'Đi bộ hôm nay.\nCà phê ngày mai'}
            </ThemedText>
            <ThemedText style={textStyles.secondary}>
              Tích điểm từ những bước chân hợp lệ và đổi voucher cà phê, ăn uống và đời sống quanh bạn.
            </ThemedText>
          </View>
          <View style={[screenStyles.card, screenStyles.row]}>
            <Image
              accessible={false}
              source={require('@/assets/images/welcome-coffee.jpg')}
              style={screenStyles.thumbnail}
              contentFit="cover"
            />
            <View style={screenStyles.flex}>
              <ThemedText type="caption" style={textStyles.secondary}>Voucher cà phê mẫu</ThemedText>
              <ThemedText type="section">Giảm 30.000đ</ThemedText>
              <ThemedText type="caption" style={textStyles.secondary}>1.000 điểm, minh họa</ThemedText>
            </View>
          </View>
          <View style={screenStyles.spaced}>
            <AppleButton
              disabled={busy}
              onPress={() => {
                if (authUnavailableReason) setError(authUnavailableReason);
                else void attempt(signInWithApple);
              }}
            />
            <Button
              variant="outline"
              label="Tiếp tục với Google"
              busy={busy}
              icon={
                <Image
                  accessible={false}
                  source={require('@/assets/images/google-sign-in.png')}
                  style={controlStyles.googleIcon}
                  contentFit="contain"
                />
              }
              onPress={() => {
                if (googleUnavailable) {
                  setError(googleUnavailable);
                  return;
                }
                void attempt(signIn);
              }}
            />
            <Button
              variant="secondary"
              label="Tiếp tục với email"
              disabled={pending}
              onPress={() => {
                setError(authUnavailableReason);
                if (!authUnavailableReason) router.push('/email-sign-in');
              }}
            />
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
            <TextAction label="Thử lại phiên đăng nhập" disabled={pending} onPress={() => void attempt(restore)} />
          )}
          <LegalLinks />
        </SafeAreaView>
      </ScrollView>
      <PhotoStatusBar overPhoto={overPhoto} />
    </View>
  );
}
