import type { ReactNode } from 'react';
import type { StyleProp, ViewStyle } from 'react-native';
import Animated, { Easing, FadeIn, FadeOut, LayoutAnimationConfig, LinearTransition, ReduceMotion } from 'react-native-reanimated';

import { duration } from '@/styles/tokens';

// Reanimated reads the setting only when the app starts, so callers check useReducedMotion instead.
const fadeIn = FadeIn.duration(duration.fade).reduceMotion(ReduceMotion.Never);
const fadeOut = FadeOut.duration(duration.fade).reduceMotion(ReduceMotion.Never);

// Moves and resizes a view. Leave it out with reduced motion.
export const glide = LinearTransition.duration(duration.move).easing(Easing.out(Easing.cubic)).reduceMotion(ReduceMotion.Never);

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
