import { useRouter } from 'expo-router';
import { RefreshControl, ScrollView, View } from 'react-native';

import { BackButton } from '@/components/back-button';
import { Heading } from '@/components/heading';
import { Loading } from '@/components/loading';
import { Message } from '@/components/message';
import { ProgressBar } from '@/components/progress-bar';
import { ThemedText } from '@/components/themed-text';
import { useHealthConsent } from '@/features/auth/use-health-consent';
import { textStyles } from '@/styles/components';
import { screenStyles } from '@/styles/screens';
import { palette } from '@/styles/tokens';

import type { Challenge } from './dto';
import { formatDay } from './format';
import { useChallenge } from './use-challenge';

const numberFormat = new Intl.NumberFormat('vi-VN');

const statusLabels: Record<Challenge['status'], string> = {
  upcoming: 'Sắp diễn ra',
  active: 'Đang diễn ra',
  finished: 'Đã kết thúc',
};

export function ChallengeDetail() {
  const router = useRouter();
  const { state, refreshing, refresh } = useChallenge();
  const { consent, sharing } = useHealthConsent();
  // Unknown while the choice is loading or could not be loaded.
  const sharingOff = consent !== null && !sharing;
  const canRefresh = state.status === 'ready' || state.status === 'error';
  const challenge = state.status === 'ready' ? state.data.challenge : null;

  return (
    <ScrollView
      contentContainerStyle={screenStyles.content}
      refreshControl={canRefresh
        ? <RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={palette.accent} colors={[palette.accent]} />
        : undefined}>
      <BackButton />
      <Heading title="Thử thách" />
      {state.status === 'loading' && <Loading label="Đang tải thử thách" />}
      {state.status === 'unavailable' && (
        <Message title="Chưa có dữ liệu thử thách" body="Thử thách chưa sẵn sàng trong phiên bản này." />
      )}
      {state.status === 'error' && (
        <Message
          alert
          title="Chưa thể tải thử thách"
          body="Hãy kiểm tra kết nối rồi thử lại."
          action={refreshing ? 'Đang thử lại…' : 'Thử lại'}
          busy={refreshing}
          onPress={refresh}
        />
      )}
      {state.status === 'ready' && state.stale && (
        <ThemedText accessibilityRole="alert" type="small" style={textStyles.error}>
          Chưa thể cập nhật. Đang hiển thị dữ liệu từ lần tải trước. Kéo xuống để thử lại.
        </ThemedText>
      )}
      {state.status === 'ready' && challenge === null && (
        <Message title="Chưa có thử thách nào" body="Khi có thử thách mới, bạn sẽ thấy ở đây và được tự động tham gia." />
      )}
      {challenge !== null && (
        <>
          {sharingOff && challenge.status !== 'finished' && (
            <Message
              title="Bạn chưa cho phép chia sẻ số bước"
              body="Tiến độ thử thách chỉ cập nhật khi bạn cho phép Dibo đọc số bước."
              action="Xem lựa chọn chia sẻ"
              onPress={() => router.dismissTo({ pathname: '/account', params: { sheet: 'steps' } })}
            />
          )}
          <Summary challenge={challenge} />
          <ThemedText type="small" style={textStyles.secondary}>
            Bạn được tự động tham gia. Ngày được tính theo giờ Việt Nam và số bước nhập tay không được tính. Số bước đồng bộ muộn tối đa 7 ngày vẫn được tính.
          </ThemedText>
        </>
      )}
    </ScrollView>
  );
}

function Summary({ challenge }: { challenge: Challenge }) {
  const { status, title, first_day: firstDay, last_day: lastDay, target_steps: target, steps } = challenge;
  const days = firstDay === lastDay ? `Ngày ${formatDay(firstDay)}` : `Từ ${formatDay(firstDay)} đến hết ${formatDay(lastDay)}`;
  const reward = rewardText(challenge);

  return (
    <View style={[screenStyles.card, screenStyles.spaced]}>
      <View accessible style={screenStyles.tight}>
        <ThemedText type="small" style={textStyles.secondary}>{statusLabels[status]}</ThemedText>
        <ThemedText type="section">{title}</ThemedText>
        <ThemedText type="small" style={textStyles.secondary}>{days}</ThemedText>
      </View>
      {status !== 'upcoming' && (
        <>
          <View accessible>
            <ThemedText type="display" numberOfLines={1} adjustsFontSizeToFit maxFontSizeMultiplier={1.2}>{numberFormat.format(steps)}</ThemedText>
            <ThemedText type="small" style={textStyles.secondary}>{`trên ${numberFormat.format(target)} bước`}</ThemedText>
          </View>
          <ProgressBar label="Tiến độ thử thách" value={steps} total={target} />
        </>
      )}
      <ThemedText>{progressText(challenge)}</ThemedText>
      {reward !== null && <ThemedText type="smallBold">{reward}</ThemedText>}
    </View>
  );
}

function progressText({ status, reached, steps, target_steps: target }: Challenge) {
  if (status === 'upcoming') return `Mục tiêu là ${numberFormat.format(target)} bước trong thời gian thử thách.`;
  if (reached) return 'Bạn đã đạt mục tiêu của thử thách.';
  return status === 'finished' ? 'Bạn chưa đạt mục tiêu lần này.' : `Còn ${numberFormat.format(target - steps)} bước để đạt mục tiêu.`;
}

function rewardText({ status, reached, reward_points: reward, reward_credited: credited }: Challenge) {
  if (reward === null) return null;
  const points = `${numberFormat.format(reward)} điểm`;
  if (credited) return `Đã cộng ${points} thưởng vào ví.`;
  if (reached) return `Bạn được thưởng ${points}. Điểm chưa được cộng vào ví.`;
  return status === 'finished' ? null : `Thưởng ${points} khi đạt mục tiêu.`;
}
