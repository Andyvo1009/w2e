import LottieView from 'lottie-react-native';
import { Platform, View, useWindowDimensions } from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';

import { walkStyles } from '@/styles/components';
import { size, spacing } from '@/styles/tokens';

const source = require('@/assets/walk.json');

export function WalkAnimation() {
  const reduceMotion = useReducedMotion();
  const { height, width } = useWindowDimensions();
  const artWidth = Math.min(size.walkingArt, height * size.walkingViewportRatio, Math.max(0, width - 2 * spacing.xl));

  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      pointerEvents="none"
      style={[walkStyles.frame, { width: artWidth }]}>
      <LottieView
        source={source}
        autoPlay={!reduceMotion}
        loop={!reduceMotion}
        renderMode={Platform.OS === 'android' ? 'SOFTWARE' : 'AUTOMATIC'}
        style={walkStyles.animation}
      />
    </View>
  );
}
