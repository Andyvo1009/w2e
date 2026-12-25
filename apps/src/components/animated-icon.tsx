import * as SplashScreen from 'expo-splash-screen';
import { useState } from 'react';
import { View } from 'react-native';
import Animated, { FadeOut, ReduceMotion } from 'react-native-reanimated';

import { ThemedText } from '@/components/themed-text';
import { screenStyles } from '@/styles/screens';

// A fade is safe with reduced motion. By default it would be skipped and the screen would jump.
const exiting = FadeOut.reduceMotion(ReduceMotion.Never);

export function AnimatedSplashOverlay() {
  const [visible, setVisible] = useState(true);

  return visible && (
    <Animated.View style={screenStyles.splash} exiting={exiting} pointerEvents="none">
      <View onLayout={() => {
        void SplashScreen.hideAsync().finally(() => setVisible(false));
      }}>
        <ThemedText type="title">walk &amp; earn.</ThemedText>
      </View>
    </Animated.View>
  );
}
