import { View } from 'react-native';
import Animated, { useAnimatedStyle } from 'react-native-reanimated';

import { progressStyles } from '@/styles/components';

import { useFill } from './use-fill';

type Props = { label: string; value: number; total: number; onPhoto?: boolean };

export function ProgressBar({ label, value, total, onPhoto = false }: Props) {
  const percent = Math.min(100, Math.floor((value / total) * 100));
  const fill = useFill(percent);
  const width = useAnimatedStyle(() => ({ width: `${fill.get()}%` }));

  return (
    <View
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={label}
      accessibilityValue={{ min: 0, max: 100, now: percent }}
      style={[progressStyles.track, onPhoto && progressStyles.trackOnPhoto]}>
      <Animated.View style={[progressStyles.fill, onPhoto && progressStyles.fillOnPhoto, width]} />
    </View>
  );
}
