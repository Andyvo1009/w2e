import { View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { dashboardStyles } from '@/styles/activity';
import { textStyles } from '@/styles/components';

// Two clipped half rings draw the arc, so the app needs no SVG dependency.
export function GoalRing({ percent }: { percent: number }) {
  const angle = percent * 3.6;

  return (
    <View
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel="Tiến độ mục tiêu hôm nay"
      accessibilityValue={{ min: 0, max: 100, now: percent }}
      style={dashboardStyles.ring}>
      <View style={[dashboardStyles.ringCircle, dashboardStyles.ringTrack]} />
      <HalfArc side="right" angle={Math.min(angle, 180)} />
      {angle > 180 && <HalfArc side="left" angle={angle} />}
      <ThemedText type="title" maxFontSizeMultiplier={1.2} style={dashboardStyles.ringValue}>{percent}%</ThemedText>
      <ThemedText type="caption" maxFontSizeMultiplier={1.2} style={textStyles.onForestMuted}>mục tiêu</ThemedText>
    </View>
  );
}

function HalfArc({ side, angle }: { side: 'left' | 'right'; angle: number }) {
  return (
    <View style={[dashboardStyles.ringHalf, side === 'right' ? dashboardStyles.ringRight : dashboardStyles.ringLeft]}>
      <View
        style={[
          dashboardStyles.ringBox,
          side === 'right' && dashboardStyles.ringBoxRight,
          { transform: [{ rotate: `${angle - 180}deg` }] },
        ]}>
        <View style={[dashboardStyles.ringHalf, dashboardStyles.ringRight]}>
          <View style={[dashboardStyles.ringCircle, dashboardStyles.ringBoxRight, dashboardStyles.ringFill]} />
        </View>
      </View>
    </View>
  );
}
