import { useLocalSearchParams } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { ScrollView } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { BackButton } from '@/components/back-button';
import { useAuth } from '@/features/auth/session-context';
import { ShareActivity } from '@/features/recording/share-activity';
import { screenStyles } from '@/styles/screens';

export default function ShareActivityScreen() {
  const { session } = useAuth();
  const { id } = useLocalSearchParams<{ id: string }>();
  if (!session) return null;

  return (
    <SafeAreaView style={screenStyles.screen}>
      <StatusBar style="dark" />
      <ScrollView contentContainerStyle={[screenStyles.content, screenStyles.fill]}>
        <BackButton />
        <ShareActivity userID={session.user.id} id={id} />
      </ScrollView>
    </SafeAreaView>
  );
}
