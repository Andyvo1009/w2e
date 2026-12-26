import type { ReactNode } from 'react';
import type { StyleProp, ViewStyle } from 'react-native';
import Animated, { Easing, FadeIn, FadeOut, Keyframe, LayoutAnimationConfig, ReduceMotion } from 'react-native-reanimated';

import { duration } from '@/styles/tokens';

// Reanimated reads the setting only when the app starts, so callers check useReducedMotion instead.
export const fadeIn = FadeIn.duration(duration.fade).reduceMotion(ReduceMotion.Never);
export const fadeOut = FadeOut.duration(duration.fade).reduceMotion(ReduceMotion.Never);

// Opens the controls of a recording out of the start button. The style sets the origin. Use fadeIn with reduced motion.
export const openUp = new Keyframe({
  from: { opacity: 0, transform: [{ scale: 0.3 }] },
  to: { opacity: 1, transform: [{ scale: 1 }], easing: Easing.out(Easing.cubic) },
}).duration(duration.move).reduceMotion(ReduceMotion.Never);

type CrossFadeProps = {
  id: string;
  // Text turns this off, because two lines on top of each other cannot be read.
  overlap?: boolean;
  style?: StyleProp<ViewStyle>;
  children?: ReactNode;
};

// Fades from the old content to the new one when the id changes. Safe with reduced motion.
export function CrossFade({ id, overlap = true, style, children }: CrossFadeProps) {
  return (
    <LayoutAnimationConfig skipEntering skipExiting>
      <Animated.View key={id} entering={fadeIn} exiting={overlap ? fadeOut : undefined} style={style}>{children}</Animated.View>
    </LayoutAnimationConfig>
  );
}
