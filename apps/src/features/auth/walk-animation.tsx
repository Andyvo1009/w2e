import LottieView from 'lottie-react-native';
import { Platform, View, useWindowDimensions } from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';

import { Spacing } from '@/constants/theme';

const source = require('@/assets/walk.json');

export function WalkAnimation() {
  const reduceMotion = useReducedMotion();
  const { height, width } = useWindowDimensions();
  const size = Math.min(220, height * 0.28, Math.max(0, width - 2 * Spacing.four));

  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      pointerEvents="none"
      style={{ width: size, height: size, alignSelf: 'center' }}>
      <LottieView
        source={source}
        autoPlay={!reduceMotion}
        loop={false}
        renderMode={Platform.OS === 'android' ? 'SOFTWARE' : 'AUTOMATIC'}
        style={{ flex: 1 }}
      />
    </View>
  );
}
