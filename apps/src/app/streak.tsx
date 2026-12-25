import { StatusBar } from 'expo-status-bar';
import { SafeAreaView } from 'react-native-safe-area-context';

import { StreakDetail } from '@/features/activity/streak-detail';
import { screenStyles } from '@/styles/screens';

export default function StreakScreen() {
  return (
    <SafeAreaView style={screenStyles.screen}>
      <StatusBar style="dark" />
      <StreakDetail />
    </SafeAreaView>
  );
}
