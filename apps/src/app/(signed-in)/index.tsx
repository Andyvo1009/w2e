import { StatusBar } from 'expo-status-bar';
import { RefreshControl, ScrollView } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { DailyDashboard } from '@/features/activity/daily-dashboard';
import { TodayHeader } from '@/features/activity/today-header';
import { useDailyActivity } from '@/features/activity/use-daily-activity';
import { useAuth } from '@/features/auth/session-context';
import { ActivitiesLink, RecordButton } from '@/features/recording/record-button';
import { screenStyles } from '@/styles/screens';
import { palette } from '@/styles/tokens';

export default function HomeScreen() {
  const { session } = useAuth();
  const feed = useDailyActivity();
  const canRefresh = feed.state.status === 'ready' || feed.state.status === 'error' || feed.state.status === 'empty';

  return (
    <SafeAreaView style={screenStyles.screen} edges={['top', 'left', 'right']}>
      <StatusBar style="dark" />
      <ScrollView
        contentContainerStyle={screenStyles.content}
        refreshControl={canRefresh
          ? <RefreshControl refreshing={feed.refreshing} onRefresh={feed.refresh} tintColor={palette.forest} />
          : undefined}>
        <TodayHeader fullName={session?.user.full_name ?? ''} />
        <DailyDashboard feed={feed} goal={session?.user.daily_step_goal ?? null} />
        {/* Recording does not need step data. The dashboard places the button itself when it has steps. */}
        {feed.state.status !== 'ready' && feed.state.status !== 'loading' && (
          <>
            <RecordButton secondary />
            <ActivitiesLink />
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}
