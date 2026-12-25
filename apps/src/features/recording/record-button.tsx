import { useRouter } from 'expo-router';
import { Pressable } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { controlStyles } from '@/styles/components';

import { useActiveRecording } from './use-active-recording';

export function RecordButton({ secondary = false }: { secondary?: boolean }) {
  const router = useRouter();
  const { state } = useActiveRecording();
  const recording = state.status === 'ready' ? state.recording : null;
  const activity = recording?.kind === 'run' ? 'buổi chạy bộ' : 'buổi đi bộ';
  const label = recording === null ? 'Bắt đầu đi bộ' : recording.status === 'paused' ? `Đang tạm dừng ${activity}` : `Đang ghi ${activity}`;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityHint={recording === null ? undefined : 'Mở màn hình ghi'}
      onPress={() => router.push('/record')}
      style={({ pressed }) => [
        controlStyles.button,
        secondary && recording === null ? controlStyles.secondary : controlStyles.primary,
        pressed && controlStyles.pressed,
      ]}>
      <ThemedText type="smallBold" style={controlStyles.buttonText}>{label}</ThemedText>
    </Pressable>
  );
}

export function ActivitiesLink() {
  const router = useRouter();

  return (
    <Pressable
      accessibilityRole="button"
      onPress={() => router.push('/activities')}
      style={({ pressed }) => [controlStyles.textAction, pressed && controlStyles.pressed]}>
      <ThemedText type="smallBold">Xem các buổi tập đã ghi</ThemedText>
    </Pressable>
  );
}
