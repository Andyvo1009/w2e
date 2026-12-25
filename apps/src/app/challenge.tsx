import { StatusBar } from 'expo-status-bar';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ChallengeDetail } from '@/features/challenge/challenge-detail';
import { screenStyles } from '@/styles/screens';

export default function ChallengeScreen() {
  return (
    <SafeAreaView style={screenStyles.screen}>
      <StatusBar style="dark" />
      <ChallengeDetail />
    </SafeAreaView>
  );
}
