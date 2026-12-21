import { StatusBar } from 'expo-status-bar';
import { RefreshControl, ScrollView } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { DailyDashboard } from '@/features/activity/daily-dashboard';
import { SampleActivityPicker, SampleActivityProvider } from '@/features/activity/sample-activity';
import { TodayHeader } from '@/features/activity/today-header';
import { useDailyActivity } from '@/features/activity/use-daily-activity';
import { useAuth } from '@/features/auth/session-context';
import { screenStyles } from '@/styles/screens';
import { palette } from '@/styles/tokens';

export default function HomeScreen() {
  return __DEV__ ? <SampleActivityProvider><Today /></SampleActivityProvider> : <Today />;
}

function Today() {
  const { session } = useAuth();
  const feed = useDailyActivity();
  const canRefresh = feed.state.status === 'ready' || feed.state.status === 'error';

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
        {__DEV__ && <SampleActivityPicker />}
      </ScrollView>
    </SafeAreaView>
  );
}
