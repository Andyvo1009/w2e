import { useFocusEffect, useNavigation } from 'expo-router';
import { useCallback } from 'react';
import { RefreshControl, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useTabBarSpace } from '@/components/app-tabs';
import { PhotoStatusBar, usePhotoStatusBar } from '@/components/photo-status-bar';
import { DailyDashboard } from '@/features/activity/daily-dashboard';
import { TodayHero } from '@/features/activity/today-hero';
import { useDailyActivity } from '@/features/activity/use-daily-activity';
import { useGoalReached } from '@/features/activity/use-goal-reached';
import { useAuth } from '@/features/auth/session-context';
import { screenStyles } from '@/styles/screens';
import { palette, size } from '@/styles/tokens';

export default function HomeScreen() {
  const { session } = useAuth();
  const feed = useDailyActivity();
  const navigation = useNavigation();
  const { top } = useSafeAreaInsets();
  const heroHeight = size.homeHero + top;
  const { overPhoto, onScroll } = usePhotoStatusBar(heroHeight);
  const paddingBottom = useTabBarSpace();
  const goal = session?.user.daily_step_goal ?? null;
  useGoalReached(feed.state, goal);
  const canRefresh = feed.state.status === 'ready' || feed.state.status === 'error' || feed.state.status === 'empty';

  // iOS reads the color from the native screen that holds the tabs.
  useFocusEffect(useCallback(() => {
    const tabs = navigation.getParent();
    tabs?.setOptions({ statusBarStyle: overPhoto ? 'light' : 'dark' });
    return () => tabs?.setOptions({ statusBarStyle: 'dark' });
  }, [navigation, overPhoto]));

  return (
    <View style={screenStyles.screen}>
      <ScrollView
        contentInsetAdjustmentBehavior="never"
        contentContainerStyle={{ paddingBottom }}
        onScroll={onScroll}
        scrollEventThrottle={16}
        refreshControl={canRefresh
          ? <RefreshControl refreshing={feed.refreshing} onRefresh={feed.refresh} progressViewOffset={top} tintColor={palette.accent} colors={[palette.accent]} />
          : undefined}>
        <TodayHero state={feed.state} goal={goal} fullName={session?.user.full_name ?? ''} top={top} height={heroHeight} />
        <View style={screenStyles.content}>
          <DailyDashboard feed={feed} goal={goal} />
        </View>
      </ScrollView>
      <PhotoStatusBar overPhoto={overPhoto} cover={palette.ink} />
    </View>
  );
}
