import { useLocalSearchParams } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { ScrollView } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { BackButton } from '@/components/back-button';
import { useAuth } from '@/features/auth/session-context';
import { ActivityDetail } from '@/features/recording/activity-detail';
import { UploadQuestion } from '@/features/recording/upload-question';
import { screenStyles } from '@/styles/screens';

export default function ActivityScreen() {
  const { session } = useAuth();
  // The recording screen opens this with `finished` when a recording ends.
  const { id, finished } = useLocalSearchParams<{ id: string; finished?: string }>();
  if (!session) return null;

  return (
    <SafeAreaView style={screenStyles.screen}>
      <StatusBar style="dark" />
      <ScrollView contentContainerStyle={screenStyles.content}>
        <BackButton />
        <ActivityDetail userID={session.user.id} id={id} />
      </ScrollView>
      {finished !== undefined && <UploadQuestion userID={session.user.id} />}
    </SafeAreaView>
  );
}
