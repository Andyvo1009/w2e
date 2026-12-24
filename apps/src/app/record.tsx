import { useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { SymbolView } from 'expo-symbols';
import { Pressable, ScrollView } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { RecordingScreen } from '@/features/recording/recording-screen';
import { controlStyles } from '@/styles/components';
import { screenStyles } from '@/styles/screens';
import { palette, size } from '@/styles/tokens';

export default function RecordScreen() {
  const router = useRouter();

  return (
    <SafeAreaView style={screenStyles.screen}>
      <StatusBar style="dark" />
      <ScrollView contentContainerStyle={screenStyles.content}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Quay lại"
          onPress={() => router.canGoBack() ? router.back() : router.replace('/')}
          style={({ pressed }) => [controlStyles.back, pressed && controlStyles.pressed]}>
          <SymbolView name={{ ios: 'chevron.left', android: 'arrow_back', web: 'arrow_back' }} tintColor={palette.forest} size={size.tabIcon} />
        </Pressable>
        <RecordingScreen />
      </ScrollView>
    </SafeAreaView>
  );
}
