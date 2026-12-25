import { StatusBar } from 'expo-status-bar';

import { RecordingScreen } from '@/features/recording/recording-screen';

export default function RecordScreen() {
  return (
    <>
      <StatusBar style="dark" />
      <RecordingScreen />
    </>
  );
}
