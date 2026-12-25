import { View } from 'react-native';
import Animated, { type SharedValue, useAnimatedStyle } from 'react-native-reanimated';

import { ThemedText } from '@/components/themed-text';
import { dashboardStyles } from '@/styles/activity';
import { textStyles } from '@/styles/components';

import { useFill } from './use-fill';

// Two clipped half rings draw the arc, so the app needs no SVG dependency.
export function GoalRing({ percent }: { percent: number }) {
  const fill = useFill(percent);

  return (
    <View
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel="Tiến độ mục tiêu hôm nay"
      accessibilityValue={{ min: 0, max: 100, now: percent }}
      style={dashboardStyles.ring}>
      <View style={[dashboardStyles.ringCircle, dashboardStyles.ringTrack]} />
      <HalfArc side="right" fill={fill} />
      <HalfArc side="left" fill={fill} />
      <ThemedText type="title" maxFontSizeMultiplier={1.2} style={dashboardStyles.ringValue}>{percent}%</ThemedText>
      <ThemedText type="caption" maxFontSizeMultiplier={1.2} style={textStyles.onForestMuted}>mục tiêu</ThemedText>
    </View>
  );
}

function HalfArc({ side, fill }: { side: 'left' | 'right'; fill: SharedValue<number> }) {
  const right = side === 'right';
  const rotation = useAnimatedStyle(() => {
    const angle = fill.get() * 3.6;
    return {
      // The left half starts once the right half is full.
      opacity: right || angle > 180 ? 1 : 0,
      transform: [{ rotate: `${(right ? Math.min(angle, 180) : angle) - 180}deg` }],
    };
  });

  return (
    <View style={[dashboardStyles.ringHalf, right ? dashboardStyles.ringRight : dashboardStyles.ringLeft]}>
      <Animated.View style={[dashboardStyles.ringBox, right && dashboardStyles.ringBoxRight, rotation]}>
        <View style={[dashboardStyles.ringHalf, dashboardStyles.ringRight]}>
          <View style={[dashboardStyles.ringCircle, dashboardStyles.ringBoxRight, dashboardStyles.ringFill]} />
        </View>
      </Animated.View>
    </View>
  );
}
