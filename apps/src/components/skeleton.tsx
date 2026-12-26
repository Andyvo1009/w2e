import { useEffect } from 'react';
import type { StyleProp, ViewStyle } from 'react-native';
import Animated, { ReduceMotion, useAnimatedStyle, useSharedValue, withDelay, withRepeat, withSequence, withTiming } from 'react-native-reanimated';

import { skeletonStyles } from '@/styles/components';
import { duration } from '@/styles/tokens';

import { useReducedMotion } from './use-reduced-motion';

const never = ReduceMotion.Never;

type Props = { onInk?: boolean; style: StyleProp<ViewStyle> };

// Holds the place of something that is loading. Stays invisible at first, so a quick answer does
// not flash. Say what is loading in a label next to it.
export function Skeleton({ onInk = false, style }: Props) {
  const reducedMotion = useReducedMotion();
  const opacity = useSharedValue(0);

  useEffect(() => {
    const appear = withTiming(1, { duration: duration.fade, reduceMotion: never });
    const breathe = withRepeat(withTiming(0.5, { duration: duration.breathe, reduceMotion: never }), -1, true, undefined, never);
    opacity.set(withDelay(duration.wait, reducedMotion ? appear : withSequence(never, appear, breathe), never));
  }, [opacity, reducedMotion]);
  const animated = useAnimatedStyle(() => ({ opacity: opacity.get() }));

  return (
    <Animated.View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[skeletonStyles.block, onInk && skeletonStyles.onInk, style, animated]}
    />
  );
}
