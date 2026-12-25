import { useEffect } from 'react';
import { Easing, ReduceMotion, useSharedValue, withTiming } from 'react-native-reanimated';

import { useReducedMotion } from '@/components/use-reduced-motion';
import { duration } from '@/styles/tokens';

const timing = { duration: duration.fill, easing: Easing.out(Easing.cubic), reduceMotion: ReduceMotion.Never };

// Fills from the last value to the new one, or shows it straight away with reduced motion.
export function useFill(percent: number) {
  const reducedMotion = useReducedMotion();
  const fill = useSharedValue(reducedMotion ? percent : 0);

  useEffect(() => {
    fill.set(reducedMotion ? percent : withTiming(percent, timing));
  }, [fill, percent, reducedMotion]);

  return fill;
}
