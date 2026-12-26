import { useRouter } from 'expo-router';
import { Pressable, View } from 'react-native';

import { Group, Row } from '@/components/group';
import { ProgressBar } from '@/components/progress-bar';
import { Skeleton } from '@/components/skeleton';
import { ThemedText } from '@/components/themed-text';
import { dashboardStyles } from '@/styles/activity';
import { controlStyles, textStyles } from '@/styles/components';
import { screenStyles } from '@/styles/screens';

import { formatPoints, formatSteps, stepsToUnlock } from './format';
import { useRewardGoal } from './use-reward-goal';
import { VoucherImage } from './voucher-image';

// The voucher the user is saving for, on Hôm nay. `loading` means the balance is on its way.
export function RewardGoalCard({ balance, loading }: { balance: number | null; loading: boolean }) {
  const router = useRouter();
  const state = useRewardGoal();

  if (state.status === 'none') {
    return (
      <Group>
        <Row label="Chọn ưu đãi để theo dõi" detail="Xem bạn còn thiếu bao nhiêu điểm ngay tại đây." onPress={() => router.navigate('/explore')} />
      </Group>
    );
  }
  if (state.status === 'loading') return <LoadingCard />;
  if (state.status !== 'ready') return null;

  const { voucher } = state;
  const missing = balance === null ? null : Math.max(0, voucher.points_price - balance);
  const steps = stepsToUnlock(voucher);
  return (
    <Pressable
      accessibilityRole="link"
      onPress={() => router.navigate({ pathname: '/explore/[id]', params: { id: voucher.id } }, { withAnchor: true })}
      style={({ pressed }) => [screenStyles.card, dashboardStyles.reward, pressed && controlStyles.pressed]}>
      <View style={dashboardStyles.rewardHeader}>
        <View style={screenStyles.flex}>
          <ThemedText type="caption" style={textStyles.secondary}>Mục tiêu tiếp theo</ThemedText>
          <ThemedText type="section" numberOfLines={2}>{voucher.title}</ThemedText>
          <ThemedText type="small" style={textStyles.secondary}>{voucher.partner}</ThemedText>
        </View>
        <VoucherImage voucher={voucher} style={screenStyles.thumbnail} />
      </View>
      {balance !== null && <ProgressBar label="Tiến độ đổi ưu đãi" value={balance} total={voucher.points_price} />}
      {loading && <Skeleton style={dashboardStyles.rewardBar} />}
      <View style={screenStyles.spread}>
        {loading && <Skeleton style={dashboardStyles.rewardLine} />}
        {missing !== null && <ThemedText type="smallBold">{missing > 0 ? `Còn ${formatPoints(missing)}` : steps > 0 ? `Còn ${formatSteps(steps)} để mở khóa` : 'Đã đủ điểm'}</ThemedText>}
        <ThemedText type="small" style={textStyles.secondary}>{formatPoints(voucher.points_price)}</ThemedText>
      </View>
    </Pressable>
  );
}

function LoadingCard() {
  return (
    <View style={[screenStyles.card, dashboardStyles.reward]}>
      <View style={dashboardStyles.rewardHeader}>
        <View style={screenStyles.flex}>
          <Skeleton style={dashboardStyles.rewardLine} />
          <Skeleton style={dashboardStyles.rewardTitle} />
          <Skeleton style={dashboardStyles.rewardLine} />
        </View>
        <Skeleton style={[screenStyles.thumbnail, dashboardStyles.rewardImage]} />
      </View>
      <Skeleton style={dashboardStyles.rewardBar} />
      <Skeleton style={dashboardStyles.rewardLine} />
    </View>
  );
}
