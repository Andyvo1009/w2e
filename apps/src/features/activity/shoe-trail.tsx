import { Image } from 'expo-image';
import { View } from 'react-native';
import Animated, { type SharedValue, useAnimatedStyle } from 'react-native-reanimated';

import { useFill } from '@/components/use-fill';
import { trailPrints, trailStyles } from '@/styles/activity';
import { palette } from '@/styles/tokens';

const print = require('@/assets/images/shoe-print.png');

// How many steps one print of the trail stands for.
export const stepsPerPrint = (goal: number) => goal / trailPrints.length;

type Props = { steps: number; goal: number };

// The way to today's goal. Each print fills once its steps are walked.
export function ShoeTrail({ steps, goal }: Props) {
  return (
    <View
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel="Tiến độ mục tiêu hôm nay"
      accessibilityValue={{ min: 0, max: 100, now: Math.min(100, Math.floor((steps / goal) * 100)) }}>
      <Trail filled={Math.min(trailPrints.length, Math.floor(steps / stepsPerPrint(goal)))} />
    </View>
  );
}

// The same trail without any progress, while there are no steps or no goal to show.
export function EmptyTrail() {
  return (
    <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Trail filled={0} />
    </View>
  );
}

function Trail({ filled }: { filled: number }) {
  const fill = useFill(filled);

  return (
    <View style={trailStyles.trail}>
      <View style={trailStyles.prints}>
        {trailPrints.map((position, index) => (
          <View key={index} style={[trailStyles.print, position]}>
            <Image source={print} tintColor={palette.inkTrack} style={trailStyles.image} />
            <Filled index={index} fill={fill} />
          </View>
        ))}
      </View>
    </View>
  );
}

function Filled({ index, fill }: { index: number; fill: SharedValue<number> }) {
  const style = useAnimatedStyle(() => ({ opacity: Math.min(1, Math.max(0, fill.get() - index)) }));

  return (
    <Animated.View style={[trailStyles.filled, style]}>
      <Image source={print} tintColor={palette.reached} style={trailStyles.image} />
    </Animated.View>
  );
}
