import { Image } from 'expo-image';
import * as SplashScreen from 'expo-splash-screen';
import { useState } from 'react';
import { ActivityIndicator, View } from 'react-native';
import Animated, { FadeOut, ReduceMotion } from 'react-native-reanimated';

import { useAuth } from '@/features/auth/session-context';
import { screenStyles } from '@/styles/screens';
import { palette } from '@/styles/tokens';

// A fade is safe with reduced motion. By default it would be skipped and the screen would jump.
const exiting = FadeOut.reduceMotion(ReduceMotion.Never);

export function AnimatedSplashOverlay() {
  const { loading } = useAuth();
  const [nativeVisible, setNativeVisible] = useState(true);

  return (nativeVisible || loading) && (
    <Animated.View style={screenStyles.splash} exiting={exiting} pointerEvents="none">
      <View style={screenStyles.splashContent} onLayout={() => {
        void SplashScreen.hideAsync().finally(() => setNativeVisible(false));
      }}>
        <Image
          source={require('@/assets/images/dibo-logo/dibo-logo.svg')}
          style={screenStyles.splashLogo}
          accessibilityLabel="Dibo"
        />
        <ActivityIndicator style={screenStyles.splashSpinner} accessibilityLabel="Đang mở ứng dụng" color={palette.accent} />
      </View>
    </Animated.View>
  );
}
