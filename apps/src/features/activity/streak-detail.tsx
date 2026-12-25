import { useRouter } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { RefreshControl, ScrollView, View } from 'react-native';

import { BackButton } from '@/components/back-button';
import { Heading } from '@/components/heading';
import { Loading } from '@/components/loading';
import { Message } from '@/components/message';
import { ThemedText } from '@/components/themed-text';
import { useHealthConsent } from '@/features/auth/use-health-consent';
import { weekdayLabels } from '@/features/recording/week';
import { streakStyles } from '@/styles/activity';
import { textStyles } from '@/styles/components';
import { screenStyles } from '@/styles/screens';
import { palette, size } from '@/styles/tokens';

import type { GoalDay, Streak } from './dto';
import { useStreak } from './use-streak';

const numberFormat = new Intl.NumberFormat('vi-VN');
// The API sends calendar days, which are read here as midnight UTC.
const dateFormat = new Intl.DateTimeFormat('vi-VN', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' });

export function StreakDetail() {
  const router = useRouter();
  const { state, refreshing, refresh } = useStreak();
  const { consent, sharing } = useHealthConsent();
  // Unknown while the choice is loading or could not be loaded.
  const sharingOff = consent !== null && !sharing;
  const canRefresh = state.status === 'ready' || state.status === 'error';

  return (
    <ScrollView
      contentContainerStyle={screenStyles.content}
      refreshControl={canRefresh
        ? <RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={palette.accent} colors={[palette.accent]} />
        : undefined}>
      <BackButton />
      <Heading title="Chuỗi ngày đạt mục tiêu" />
      {state.status === 'loading' && <Loading label="Đang tải chuỗi ngày" />}
      {state.status === 'unavailable' && (
        <Message title="Chưa có dữ liệu chuỗi ngày" body="Chuỗi ngày chưa sẵn sàng trong phiên bản này." />
      )}
      {state.status === 'error' && (
        <Message
          alert
          title="Chưa thể tải chuỗi ngày"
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
      {sharingOff && (
        <Message
          title="Bạn đang tắt chia sẻ số bước"
          body="Chuỗi ngày chỉ cập nhật khi bạn cho phép Dibo đọc số bước."
          action="Xem lựa chọn chia sẻ"
          onPress={() => router.dismissTo({ pathname: '/account', params: { sheet: 'steps' } })}
        />
      )}
      {state.status === 'ready' && (
        <>
          <Summary streak={state.streak} sharingOff={sharingOff} />
          <Week days={state.streak.days} />
          <ThemedText type="small" style={textStyles.secondary}>
            Mỗi ngày đạt mục tiêu bước, chuỗi dài thêm một ngày. Ngày được tính theo giờ Việt Nam và số bước nhập tay không được tính. Đổi mục tiêu chỉ áp dụng từ hôm nay.
          </ThemedText>
        </>
      )}
    </ScrollView>
  );
}

function Summary({ streak, sharingOff }: { streak: Streak; sharingOff: boolean }) {
  const { current_streak: current, longest_streak: longest } = streak;
  const next = sharingOff ? null : nextStep(streak);

  return (
    <View accessible style={screenStyles.card}>
      {current > 0 ? (
        <>
          <ThemedText type="small" style={textStyles.secondary}>Chuỗi hiện tại</ThemedText>
          <ThemedText type="display" numberOfLines={1} adjustsFontSizeToFit maxFontSizeMultiplier={1.2}>{formatDays(current)}</ThemedText>
        </>
      ) : (
        <ThemedText type="section">{longest > 0 ? 'Sẵn sàng cho chuỗi mới' : 'Chưa có chuỗi ngày nào'}</ThemedText>
      )}
      {next !== null && <ThemedText>{next}</ThemedText>}
      {longest > 0 && <ThemedText type="small" style={textStyles.secondary}>{`Chuỗi dài nhất: ${formatDays(longest)}`}</ThemedText>}
    </View>
  );
}

function nextStep({ current_streak: current, today_done: done, days }: Streak) {
  if (done) return 'Bạn đã đạt mục tiêu hôm nay.';
  const today = days.at(-1);
  if (!today) return null;
  const missing = `${numberFormat.format(today.goal - (today.steps ?? 0))} bước`;
  return current > 0 ? `Còn ${missing} hôm nay để nối dài chuỗi.` : `Còn ${missing} hôm nay để bắt đầu chuỗi.`;
}

function Week({ days }: { days: GoalDay[] }) {
  return (
    <View style={[screenStyles.card, screenStyles.spaced]}>
      <ThemedText accessibilityRole="header" type="headline">7 ngày gần đây</ThemedText>
      <View style={streakStyles.week}>
        {days.map((day, index) => <Day key={day.date} day={day} today={index === days.length - 1} />)}
      </View>
    </View>
  );
}

function Day({ day, today }: { day: GoalDay; today: boolean }) {
  const date = new Date(`${day.date}T00:00:00Z`);
  const steps = day.steps === null
    ? 'chưa có số bước'
    : `${numberFormat.format(day.steps)} trên ${numberFormat.format(day.goal)} bước`;

  return (
    <View
      accessible
      accessibilityLabel={[today ? 'Hôm nay' : dateFormat.format(date), day.reached && 'đạt mục tiêu', steps].filter(Boolean).join(', ')}
      style={streakStyles.day}>
      <View style={[streakStyles.mark, today && streakStyles.today, day.reached && streakStyles.reached]}>
        {day.reached && <SymbolView name={{ ios: 'checkmark', android: 'check', web: 'check' }} size={size.smallIcon} tintColor={palette.surface} weight="semibold" />}
      </View>
      <ThemedText type="caption" allowFontScaling={false} style={today ? textStyles.accent : textStyles.secondary}>
        {weekdayLabels[(date.getUTCDay() + 6) % 7]}
      </ThemedText>
    </View>
  );
}

function formatDays(days: number) {
  return `${numberFormat.format(days)} ngày`;
}
