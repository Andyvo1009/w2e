import { StatusBar } from 'expo-status-bar';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useAuth } from '@/features/auth/session-context';
import { ActivityList } from '@/features/recording/activity-list';
import { screenStyles } from '@/styles/screens';

export default function ActivitiesScreen() {
  const { session } = useAuth();
  if (!session) return null;

  return (
    <SafeAreaView style={screenStyles.screen}>
      <StatusBar style="dark" />
      <ActivityList userID={session.user.id} />
    </SafeAreaView>
  );
}
