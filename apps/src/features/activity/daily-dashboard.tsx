import { useRouter } from 'expo-router';
import { Platform, View } from 'react-native';

import { TextAction } from '@/components/button';
import { Group, Row } from '@/components/group';
import { Message } from '@/components/message';
import { Skeleton } from '@/components/skeleton';
import { ThemedText } from '@/components/themed-text';
import { ChallengeRow } from '@/features/challenge/challenge-row';
import { useChallenge } from '@/features/challenge/use-challenge';
import { RecordButton } from '@/features/recording/record-button';
import { RewardGoalCard } from '@/features/rewards/reward-goal-card';
import { HoldNotice } from '@/features/wallet/hold-notice';
import { dashboardStyles } from '@/styles/activity';
import { textStyles } from '@/styles/components';
import { screenStyles } from '@/styles/screens';

import type { DailyActivity, DailyActivityFeed } from './use-daily-activity';
import { type StreakState, useStreak } from './use-streak';

const numberFormat = new Intl.NumberFormat('vi-VN');
const timeFormat = new Intl.DateTimeFormat('vi-VN', {
  hour: '2-digit',
  minute: '2-digit',
  timeZone: 'Asia/Ho_Chi_Minh',
});

// iOS never says that the user refused access, so an empty day has to mention it.
const noStepsHint = Platform.select({
  ios: 'Nếu bạn đã đi bộ, hãy mở ứng dụng Sức khỏe và kiểm tra Dibo được phép đọc Bước.',
  android: 'Nếu bạn đã đi bộ, hãy kiểm tra ứng dụng đếm bước của bạn đã chia sẻ dữ liệu với Health Connect.',
  default: 'Kéo xuống để đồng bộ lại sau khi bạn đi bộ.',
});

type Props = { feed: DailyActivityFeed; goal: number | null };

export function DailyDashboard({ feed, goal }: Props) {
  const { state, refreshing, refresh } = feed;
  const { state: streak } = useStreak();
  const { state: challenge } = useChallenge();
  // Without a challenge there is no row. After a failed load, its screen says what is wrong.
  const challengeRow = (challenge.status === 'error' || (challenge.status === 'ready' && challenge.data.challenge !== null))
    && <ChallengeRow state={challenge} />;

  if (state.status !== 'ready' && state.status !== 'loading') {
    return (
      <>
        <Problem feed={feed} />
        <Group>
          <GoalRow goal={goal} />
          <StreakRow state={streak} />
          {challengeRow}
        </Group>
        {/* Recording does not need step data. */}
        <RecordButton secondary />
      </>
    );
  }
  // While loading, the screen has its final layout with blocks in place of the numbers.
  const activity = state.status === 'ready' ? state.activity : null;
  const balance = activity?.balance ?? null;
  const walletLoading = activity === null || (balance === null && state.status === 'ready' && state.walletLoading === true);
  // Today's points can be among those on hold, so they are not shown as earned.
  const pointsToday = activity?.held ? null : activity?.pointsEarned ?? null;
  return (
    <>
      <View style={screenStyles.spaced}>
        <RecordButton />
        {state.status === 'ready'
          ? <SyncStatus activity={state.activity} stale={state.stale} refreshing={refreshing} onRefresh={refresh} />
          : <Skeleton style={dashboardStyles.syncBlock} />}
      </View>
      <RewardGoalCard balance={balance} loading={walletLoading} />
      {activity !== null && activity.held !== null && <HoldNotice held={activity.held} />}
      {(walletLoading || pointsToday !== null || balance !== null) && (
        <View style={[screenStyles.card, dashboardStyles.points]}>
          {(walletLoading || pointsToday !== null) && <Points label="điểm hôm nay" points={walletLoading ? null : pointsToday} />}
          {(walletLoading || balance !== null) && <Points label="điểm trong ví" points={balance} />}
        </View>
      )}
      <Group>
        <StreakRow state={streak} />
        {challengeRow}
      </Group>
    </>
  );
}

// Why there are no steps to show, and what the user can do about it.
function Problem({ feed: { state, refreshing, refresh, connect } }: { feed: DailyActivityFeed }) {
  const router = useRouter();

  switch (state.status) {
    case 'unavailable':
      return <Message title="Chưa có dữ liệu bước chân" body="Thiết bị hoặc phiên bản ứng dụng này chưa hỗ trợ đọc số bước." />;
    case 'permission':
      return (
        <Message
          title="Bước chân của bạn có giá trị"
          body={state.settings
            ? 'Bạn đã từ chối quyền đọc số bước. Hãy mở Health Connect và cho phép Dibo đọc Bước.'
            : 'Kết nối dữ liệu bước chân để Dibo ghi nhận các buổi đi bộ của bạn mỗi ngày.'}
          action={refreshing ? 'Đang kết nối…' : state.settings ? 'Mở Health Connect' : 'Kết nối dữ liệu sức khỏe'}
          busy={refreshing}
          onPress={connect}
        />
      );
    case 'install':
      return (
        <Message
          title="Cần Health Connect"
          body="Hãy cài đặt hoặc cập nhật Health Connect để Dibo đọc được số bước của bạn."
          action="Mở Google Play"
          busy={refreshing}
          onPress={connect}
        />
      );
    case 'consent':
      return (
        <Message
          title="Bạn chưa cho phép chia sẻ số bước"
          body="Dibo chỉ đọc và đồng bộ số bước sau khi bạn đồng ý. Bạn có thể rút lại đồng ý bất cứ lúc nào."
          action="Xem lựa chọn chia sẻ"
          onPress={() => router.navigate({ pathname: '/account', params: { sheet: 'steps' } })}
        />
      );
    case 'empty':
      return (
        <Message
          title="Chưa có số bước hôm nay"
          body={noStepsHint}
          action={refreshing ? 'Đang đồng bộ…' : 'Đồng bộ ngay'}
          busy={refreshing}
          onPress={refresh}
        />
      );
    case 'other-account':
      return (
        <Message
          title="Số bước hôm nay đã được tính cho tài khoản khác"
          body="Mỗi ngày, số bước trên một điện thoại chỉ được tính cho một tài khoản. Hãy đăng nhập lại tài khoản đã đồng bộ hôm nay để tiếp tục nhận điểm."
        />
      );
    case 'error':
      return (
        <Message
          alert
          title="Chưa thể tải hoạt động hôm nay"
          body="Hãy kiểm tra kết nối rồi thử lại."
          action={refreshing ? 'Đang thử lại…' : 'Thử lại'}
          busy={refreshing}
          onPress={refresh}
        />
      );
    default:
      return null;
  }
}

function GoalRow({ goal }: { goal: number | null }) {
  const router = useRouter();
  return (
    <Row
      label="Mục tiêu mỗi ngày"
      value={goal === null ? 'Chưa đặt' : `${numberFormat.format(goal)} bước`}
      onPress={() => router.navigate({ pathname: '/account', params: { sheet: 'goal' } })}
    />
  );
}

// The screen it opens says why there is no number yet.
function StreakRow({ state }: { state: StreakState }) {
  const router = useRouter();
  const days = state.status === 'ready' ? state.data.current_streak : 0;
  return (
    <Row
      label="Chuỗi ngày đạt mục tiêu"
      value={days > 0 ? `${numberFormat.format(days)} ngày` : undefined}
      onPress={() => router.push('/streak')}
    />
  );
}

// Without a number, a block holds its place.
function Points({ label, points }: { label: string; points: number | null }) {
  return (
    <View accessible style={screenStyles.flex}>
      {points === null
        ? <View style={dashboardStyles.pointsLoading}><Skeleton style={dashboardStyles.pointsBlock} /></View>
        : <ThemedText type="value" numberOfLines={1} adjustsFontSizeToFit>{numberFormat.format(points)}</ThemedText>}
      <ThemedText type="small" style={textStyles.secondary}>{label}</ThemedText>
    </View>
  );
}

type SyncStatusProps = { activity: DailyActivity; stale: boolean; refreshing: boolean; onRefresh: () => void };

function SyncStatus({ activity, stale, refreshing, onRefresh }: SyncStatusProps) {
  const time = timeFormat.format(activity.syncedAt);

  return (
    <View>
      <ThemedText accessibilityLiveRegion="polite" type="small" style={[textStyles.center, stale ? textStyles.error : textStyles.secondary]}>
        {stale ? `Chưa thể cập nhật. Đang hiển thị dữ liệu lúc ${time}.` : activity.source ? `Đồng bộ lúc ${time} từ ${activity.source}` : `Đồng bộ lúc ${time}`}
      </ThemedText>
      {stale && (
        <View style={dashboardStyles.syncRetry}>
          <TextAction label={refreshing ? 'Đang thử lại…' : 'Thử lại'} disabled={refreshing} onPress={onRefresh} />
        </View>
      )}
    </View>
  );
}
