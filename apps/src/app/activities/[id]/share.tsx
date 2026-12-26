import { useLocalSearchParams, useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { TitleBar } from '@/components/title-bar';
import { useAuth } from '@/features/auth/session-context';
import { ShareActivity } from '@/features/recording/share-activity';
import { screenStyles } from '@/styles/screens';

export default function ShareActivityScreen() {
  const router = useRouter();
  const { session } = useAuth();
  const { id } = useLocalSearchParams<{ id: string }>();
  if (!session) return null;

  return (
    <SafeAreaView style={screenStyles.screen}>
      <StatusBar style="dark" />
      <View style={[screenStyles.content, screenStyles.flex]}>
        <TitleBar title="Chia sẻ buổi tập" onBack={() => router.canGoBack() ? router.back() : router.replace('/')} />
        <ShareActivity userID={session.user.id} id={id} />
      </View>
    </SafeAreaView>
  );
}
