import * as SplashScreen from 'expo-splash-screen';
import { useState } from 'react';
import { View } from 'react-native';
import Animated, { FadeOut } from 'react-native-reanimated';

import { ThemedText } from '@/components/themed-text';
import { screenStyles } from '@/styles/screens';

export function AnimatedSplashOverlay() {
  const [visible, setVisible] = useState(true);

  return visible && (
    <Animated.View style={screenStyles.splash} exiting={FadeOut} pointerEvents="none">
      <View onLayout={() => {
        void SplashScreen.hideAsync().finally(() => setVisible(false));
      }}>
        <ThemedText type="title">walk &amp; earn.</ThemedText>
      </View>
    </Animated.View>
  );
}
