import { Link, useRouter } from 'expo-router';
import { ActivityIndicator, Alert, Platform, Pressable, type StyleProp, type TextStyle, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { controlStyles, textStyles } from '@/styles/components';
import { screenStyles } from '@/styles/screens';
import { palette } from '@/styles/tokens';

import { GoalRing } from './goal-ring';
import { NextRewardCard, NoRewardCard } from './next-reward-card';
import { dashboardStyles } from './styles';
import type { DailyActivity, DailyActivityFeed } from './use-daily-activity';

const numberFormat = new Intl.NumberFormat('vi-VN');
const timeFormat = new Intl.DateTimeFormat('vi-VN', {
  hour: '2-digit',
  minute: '2-digit',
  timeZone: 'Asia/Ho_Chi_Minh',
});

// iOS never says that the user refused access, so an empty day has to mention it.
const noStepsHint = Platform.select({
  ios: 'Nếu bạn đã đi bộ, hãy mở ứng dụng Sức khỏe và kiểm tra Walk & Earn được phép đọc Bước.',
  android: 'Nếu bạn đã đi bộ, hãy kiểm tra ứng dụng đếm bước của bạn đã chia sẻ dữ liệu với Health Connect.',
  default: 'Kéo xuống để đồng bộ lại sau khi bạn đi bộ.',
});

type Props = { feed: DailyActivityFeed; goal: number | null };

export function DailyDashboard({ feed, goal }: Props) {
  const { state, refreshing, refresh, connect } = feed;
  const router = useRouter();

  switch (state.status) {
    case 'loading':
      return (
        <View style={[screenStyles.card, dashboardStyles.loading]}>
          <ActivityIndicator accessibilityLabel="Đang tải hoạt động hôm nay" color={palette.forest} />
        </View>
      );
    case 'unavailable':
      return (
        <>
          <Message title="Chưa có dữ liệu bước chân" body="Thiết bị hoặc phiên bản ứng dụng này chưa hỗ trợ đọc số bước." />
          <GoalCard goal={goal} />
        </>
      );
    case 'permission':
      return (
        <>
          <Message
            title="Bước chân của bạn có giá trị."
            body={state.settings
              ? 'Bạn đã từ chối quyền đọc số bước. Hãy mở Health Connect và cho phép Walk & Earn đọc Bước.'
              : 'Kết nối dữ liệu bước chân để Walk & Earn ghi nhận các buổi đi bộ của bạn mỗi ngày.'}
            action={refreshing ? 'Đang kết nối…' : state.settings ? 'Mở Health Connect' : 'Kết nối dữ liệu sức khỏe'}
            busy={refreshing}
            onPress={connect}
          />
          <GoalCard goal={goal} />
        </>
      );
    case 'install':
      return (
        <>
          <Message
            title="Cần Health Connect"
            body="Hãy cài đặt hoặc cập nhật Health Connect để Walk & Earn đọc được số bước của bạn."
            action="Mở Google Play"
            busy={refreshing}
            onPress={connect}
          />
          <GoalCard goal={goal} />
        </>
      );
    case 'consent':
      return (
        <>
          <Message
            title="Bạn chưa cho phép chia sẻ số bước"
            body="Walk & Earn chỉ đọc và đồng bộ số bước sau khi bạn đồng ý trong mục Cá nhân. Bạn có thể rút lại đồng ý bất cứ lúc nào."
            action="Xem lựa chọn chia sẻ"
            onPress={() => router.navigate('/account')}
          />
          <GoalCard goal={goal} />
        </>
      );
    case 'empty':
      return (
        <>
          <Message
            title="Chưa có số bước hôm nay"
            body={noStepsHint}
            action={refreshing ? 'Đang đồng bộ…' : 'Đồng bộ ngay'}
            busy={refreshing}
            onPress={refresh}
          />
          <GoalCard goal={goal} />
        </>
      );
    case 'other-account':
      return (
        <>
          <Message
            title="Số bước hôm nay đã được tính cho tài khoản khác"
            body="Mỗi ngày, số bước trên một điện thoại chỉ được tính cho một tài khoản. Hãy đăng nhập lại tài khoản đã đồng bộ hôm nay để tiếp tục nhận điểm."
          />
          <GoalCard goal={goal} />
        </>
      );
    case 'error':
      return (
        <>
          <Message
            alert
            title="Chưa thể tải hoạt động hôm nay"
            body="Hãy kiểm tra kết nối rồi thử lại."
            action={refreshing ? 'Đang thử lại…' : 'Thử lại'}
            busy={refreshing}
            onPress={refresh}
          />
          <GoalCard goal={goal} />
        </>
      );
    case 'ready':
      return (
        <>
          <StepsCard steps={state.activity.steps} goal={goal} />
          {(state.activity.pointsEarned !== null || state.activity.balance !== null) && (
            <View style={dashboardStyles.pointsRow}>
              {state.activity.pointsEarned !== null && <Points label="điểm hôm nay" points={state.activity.pointsEarned} />}
              {state.activity.balance !== null && <Points label="điểm trong ví" points={state.activity.balance} />}
            </View>
          )}
          <StartWalkButton />
          <SyncStatus activity={state.activity} stale={state.stale} refreshing={refreshing} onRefresh={refresh} />
          {state.activity.nextReward === null && <NoRewardCard />}
          {state.activity.nextReward !== null && state.activity.balance !== null && (
            <NextRewardCard reward={state.activity.nextReward} balance={state.activity.balance} />
          )}
        </>
      );
  }
}

function StepsCard({ steps, goal }: { steps: number; goal: number | null }) {
  return (
    <View style={[screenStyles.card, dashboardStyles.steps]}>
      <ThemedText type="small" style={dashboardStyles.onForestMuted}>Bước hôm nay</ThemedText>
      <View style={dashboardStyles.stepsRow}>
        <View style={dashboardStyles.stepsCount}>
          <ThemedText type="display" numberOfLines={1} adjustsFontSizeToFit style={dashboardStyles.stepsValue}>
            {numberFormat.format(steps)}
          </ThemedText>
          <ThemedText style={dashboardStyles.onForestMuted}>
            {goal === null ? 'bước' : `/ ${numberFormat.format(goal)} bước`}
          </ThemedText>
        </View>
        {goal !== null && <GoalRing percent={Math.min(100, Math.floor((steps / goal) * 100))} />}
      </View>
      {goal === null ? (
        <GoalLink label="Đặt mục tiêu" style={dashboardStyles.onForestAction} />
      ) : (
        <ThemedText type="small" style={dashboardStyles.onForest}>
          {steps >= goal ? 'Đã đạt mục tiêu hôm nay' : `Còn ${numberFormat.format(goal - steps)} bước để đạt mục tiêu`}
        </ThemedText>
      )}
    </View>
  );
}

function GoalCard({ goal }: { goal: number | null }) {
  return (
    <View style={screenStyles.card}>
      <ThemedText type="smallBold" style={textStyles.secondary}>Mục tiêu bước chân</ThemedText>
      <ThemedText>{goal === null ? 'Chưa đặt mục tiêu' : `${numberFormat.format(goal)} bước/ngày`}</ThemedText>
      <GoalLink label={goal === null ? 'Đặt mục tiêu' : 'Chỉnh sửa mục tiêu'} />
    </View>
  );
}

function GoalLink({ label, style }: { label: string; style?: StyleProp<TextStyle> }) {
  return (
    <Link href="/account" asChild>
      <Pressable accessibilityRole="link" style={({ pressed }) => [controlStyles.textAction, pressed && controlStyles.pressed]}>
        <ThemedText type="smallBold" style={style}>{label}</ThemedText>
      </Pressable>
    </Link>
  );
}

function Points({ label, points }: { label: string; points: number }) {
  return (
    <View accessible style={dashboardStyles.points}>
      <ThemedText type="title" numberOfLines={1} adjustsFontSizeToFit>{numberFormat.format(points)}</ThemedText>
      <ThemedText type="small" style={textStyles.secondary}>{label}</ThemedText>
    </View>
  );
}

// Placeholder until walk recording (#25) adds a screen to open.
function StartWalkButton() {
  return (
    <Pressable
      accessibilityRole="button"
      onPress={() => Alert.alert('Sắp ra mắt', 'Tính năng ghi lại buổi đi bộ đang được phát triển.')}
      style={({ pressed }) => [controlStyles.button, controlStyles.primary, pressed && controlStyles.pressed]}>
      <ThemedText type="smallBold" style={controlStyles.buttonText}>Bắt đầu đi bộ</ThemedText>
    </Pressable>
  );
}

type SyncStatusProps = { activity: DailyActivity; stale: boolean; refreshing: boolean; onRefresh: () => void };

function SyncStatus({ activity, stale, refreshing, onRefresh }: SyncStatusProps) {
  const time = timeFormat.format(activity.syncedAt);

  return (
    <View style={dashboardStyles.sync}>
      <ThemedText
        accessibilityLiveRegion="polite"
        type="small"
        style={[controlStyles.buttonText, stale ? textStyles.error : textStyles.secondary]}>
        {stale ? `Chưa thể cập nhật. Đang hiển thị dữ liệu lúc ${time}.` : activity.source ? `Đồng bộ lúc ${time} từ ${activity.source}` : `Đồng bộ lúc ${time}`}
      </ThemedText>
      {stale && (
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ busy: refreshing, disabled: refreshing }}
          disabled={refreshing}
          onPress={onRefresh}
          style={({ pressed }) => [controlStyles.textAction, dashboardStyles.refresh, (pressed || refreshing) && controlStyles.pressed]}>
          <ThemedText type="smallBold">{refreshing ? 'Đang thử lại…' : 'Thử lại'}</ThemedText>
        </Pressable>
      )}
    </View>
  );
}

type MessageProps = {
  title: string;
  body: string;
  action?: string;
  alert?: boolean;
  busy?: boolean;
  onPress?: () => void;
};

function Message({ title, body, action, alert = false, busy = false, onPress }: MessageProps) {
  return (
    <View style={[screenStyles.card, dashboardStyles.message]}>
      <ThemedText accessibilityRole={alert ? 'alert' : undefined} style={alert && textStyles.error}>{title}</ThemedText>
      <ThemedText type="small" style={textStyles.secondary}>{body}</ThemedText>
      {action && (
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ busy, disabled: busy }}
          disabled={busy}
          onPress={onPress}
          style={({ pressed }) => [controlStyles.button, controlStyles.primary, busy && controlStyles.disabled, pressed && controlStyles.pressed]}>
          <ThemedText type="smallBold" style={controlStyles.buttonText}>{action}</ThemedText>
        </Pressable>
      )}
    </View>
  );
}
