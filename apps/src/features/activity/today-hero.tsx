import { Image } from 'expo-image';
import { Link } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, AppState, Pressable, View } from 'react-native';

import { ProgressBar } from '@/components/progress-bar';
import { ThemedText } from '@/components/themed-text';
import { dashboardStyles } from '@/styles/activity';
import { controlStyles, textStyles } from '@/styles/components';
import { screenStyles } from '@/styles/screens';
import { palette } from '@/styles/tokens';

import type { DailyActivityState } from './use-daily-activity';

const numberFormat = new Intl.NumberFormat('vi-VN');
const dateFormat = new Intl.DateTimeFormat('vi-VN', {
  weekday: 'long',
  day: 'numeric',
  month: 'long',
  timeZone: 'Asia/Ho_Chi_Minh',
});

// Vietnam is UTC+7 all year.
const vietnamOffset = 7 * 60 * 60 * 1000;

function greetingAt(date: Date) {
  const hour = new Date(date.getTime() + vietnamOffset).getUTCHours();
  if (hour < 11) return 'Chào buổi sáng';
  if (hour < 13) return 'Chào buổi trưa';
  if (hour < 18) return 'Chào buổi chiều';
  return 'Chào buổi tối';
}

type Props = { state: DailyActivityState; goal: number | null; fullName: string; height: number };

// Today's steps on a photo, or a greeting while there are no steps to show.
export function TodayHero({ state, goal, fullName, height }: Props) {
  const [now, setNow] = useState(() => new Date());
  // The given name comes last in Vietnamese names.
  const givenName = fullName.trim().split(/\s+/).at(-1);

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (next) => {
      if (next === 'active') setNow(new Date());
    });
    return () => subscription.remove();
  }, []);

  return (
    <View style={[dashboardStyles.hero, { minHeight: height }]}>
      <Image accessible={false} source={require('@/assets/images/walking-signin.png')} contentFit="cover" style={dashboardStyles.heroImage} />
      <View style={screenStyles.heroShade} />
      <View style={dashboardStyles.heroContent}>
        <ThemedText style={textStyles.onDark}>{dateFormat.format(now)}</ThemedText>
        {state.status === 'ready' ? (
          <Steps steps={state.activity.steps} goal={goal} />
        ) : state.status === 'loading' ? (
          <ActivityIndicator accessibilityLabel="Đang tải hoạt động hôm nay" color={palette.surface} style={dashboardStyles.loading} />
        ) : (
          <ThemedText accessibilityRole="header" type="title" style={textStyles.onDark}>
            {givenName ? `${greetingAt(now)}, ${givenName}` : greetingAt(now)}
          </ThemedText>
        )}
      </View>
    </View>
  );
}

function Steps({ steps, goal }: { steps: number; goal: number | null }) {
  return (
    <>
      <View style={dashboardStyles.heroSteps}>
        <ThemedText
          accessibilityRole="header"
          accessibilityLabel={`${numberFormat.format(steps)} bước hôm nay`}
          type="hero"
          numberOfLines={1}
          adjustsFontSizeToFit
          maxFontSizeMultiplier={1.2}
          style={[dashboardStyles.steps, textStyles.onDark]}>
          {numberFormat.format(steps)}
        </ThemedText>
        {goal === null ? (
          <Link href={{ pathname: '/account', params: { sheet: 'goal' } }} asChild>
            <Pressable accessibilityRole="link" style={({ pressed }) => [controlStyles.textAction, pressed && controlStyles.pressed]}>
              <ThemedText type="headline" style={textStyles.onDark}>Đặt mục tiêu</ThemedText>
            </Pressable>
          </Link>
        ) : (
          <ThemedText type="headline" style={textStyles.onDark}>
            {steps >= goal ? 'Đã đạt mục tiêu' : `Còn ${numberFormat.format(goal - steps)} bước`}
          </ThemedText>
        )}
      </View>
      {goal !== null && <ProgressBar onPhoto label="Tiến độ mục tiêu hôm nay" value={steps} total={goal} />}
    </>
  );
}
