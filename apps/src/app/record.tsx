import { StatusBar } from 'expo-status-bar';
import { ScrollView } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { BackButton } from '@/components/back-button';
import { RecordingScreen } from '@/features/recording/recording-screen';
import { screenStyles } from '@/styles/screens';

export default function RecordScreen() {
  return (
    <SafeAreaView style={screenStyles.screen}>
      <StatusBar style="dark" />
      <ScrollView contentContainerStyle={screenStyles.content}>
        <BackButton />
        <RecordingScreen />
      </ScrollView>
    </SafeAreaView>
  );
}
