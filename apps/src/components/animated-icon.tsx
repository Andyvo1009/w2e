import * as SplashScreen from 'expo-splash-screen';
import { useState } from 'react';
import { ActivityIndicator, View } from 'react-native';
import Animated, { FadeOut } from 'react-native-reanimated';

import { ThemedText } from '@/components/themed-text';
import { useAuth } from '@/features/auth/session-context';
import { screenStyles } from '@/styles/screens';
import { palette } from '@/styles/tokens';

export function AnimatedSplashOverlay() {
  const { loading } = useAuth();
  const [nativeVisible, setNativeVisible] = useState(true);

  return (nativeVisible || loading) && (
    <Animated.View style={screenStyles.splash} exiting={FadeOut} pointerEvents="none">
      <View style={screenStyles.splashContent} onLayout={() => {
        void SplashScreen.hideAsync().finally(() => setNativeVisible(false));
      }}>
        <ThemedText type="title">walk &amp; earn.</ThemedText>
        <ActivityIndicator accessibilityLabel="Đang mở ứng dụng" color={palette.forest} />
      </View>
    </Animated.View>
  );
}
