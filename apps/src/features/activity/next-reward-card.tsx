import { Image } from 'expo-image';
import { View } from 'react-native';
import Animated, { useAnimatedStyle } from 'react-native-reanimated';

import { ThemedText } from '@/components/themed-text';
import { dashboardStyles } from '@/styles/activity';
import { textStyles } from '@/styles/components';
import { screenStyles } from '@/styles/screens';

import type { NextReward } from './use-daily-activity';
import { useFill } from './use-fill';

const numberFormat = new Intl.NumberFormat('vi-VN');

export function NextRewardCard({ reward, balance }: { reward: NextReward; balance: number }) {
  const percent = Math.min(100, Math.floor((balance / reward.cost) * 100));
  const fill = useFill(percent);
  const width = useAnimatedStyle(() => ({ width: `${fill.get()}%` }));
  const remaining = reward.cost - balance;

  return (
    <View style={[screenStyles.card, dashboardStyles.reward]}>
      <View style={dashboardStyles.rewardHeader}>
        <View style={dashboardStyles.rewardTitle}>
          <ThemedText type="caption" style={[textStyles.secondary, textStyles.eyebrow]}>MỤC TIÊU TIẾP THEO</ThemedText>
          <ThemedText style={dashboardStyles.rewardName}>{reward.title}</ThemedText>
        </View>
        <Image accessible={false} source={reward.image} style={dashboardStyles.rewardImage} contentFit="cover" />
      </View>
      <View
        accessible
        accessibilityRole="progressbar"
        accessibilityLabel="Tiến độ đổi ưu đãi"
        accessibilityValue={{ min: 0, max: 100, now: percent }}
        style={[screenStyles.progressTrack, dashboardStyles.rewardTrack]}>
        <Animated.View style={[screenStyles.progressFill, width]} />
      </View>
      <View style={dashboardStyles.rewardPoints}>
        <ThemedText type="small">
          {`${numberFormat.format(balance)} / ${numberFormat.format(reward.cost)} điểm`}
        </ThemedText>
        <ThemedText type="small" style={textStyles.secondary}>
          {remaining > 0 ? `Còn ${numberFormat.format(remaining)} điểm` : 'Đã đủ điểm'}
        </ThemedText>
      </View>
      <ThemedText type="small" style={textStyles.secondary}>{reward.partner}</ThemedText>
    </View>
  );
}

// Shown until partner vouchers (#14) give the user a reward to work towards.
export function NoRewardCard() {
  return (
    <View style={[screenStyles.card, dashboardStyles.reward]}>
      <ThemedText type="caption" style={[textStyles.secondary, textStyles.eyebrow]}>MỤC TIÊU TIẾP THEO</ThemedText>
      <ThemedText style={dashboardStyles.rewardName}>Ưu đãi sắp ra mắt</ThemedText>
      <ThemedText type="small" style={textStyles.secondary}>
        Điểm bạn tích được sẽ dùng để đổi ưu đãi từ các đối tác.
      </ThemedText>
    </View>
  );
}
