import { useRouter } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { Pressable } from 'react-native';

import { Button } from '@/components/button';
import { controlStyles, tabStyles } from '@/styles/components';
import { palette, size } from '@/styles/tokens';

import { activityName } from './format';
import { useActiveRecording } from './use-active-recording';

function useRecordLink() {
  const router = useRouter();
  const { state } = useActiveRecording();
  const recording = state.status === 'ready' ? state.recording : null;
  const label = recording === null
    ? 'Bắt đầu đi bộ'
    : `${recording.status === 'paused' ? 'Đang tạm dừng' : 'Đang ghi'} ${activityName[recording.kind]}`;

  return { recording, label, hint: recording === null ? undefined : 'Mở màn hình ghi', open: () => router.push('/record') };
}

export function RecordButton({ secondary = false }: { secondary?: boolean }) {
  const { recording, label, hint, open } = useRecordLink();
  return <Button variant={secondary && recording === null ? 'secondary' : 'primary'} label={label} hint={hint} onPress={open} />;
}

// The round button next to the tabs.
export function RecordTab() {
  const { recording, label, hint, open } = useRecordLink();

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={hint}
      onPress={open}
      style={({ pressed }) => [controlStyles.round, controlStyles.floating, tabStyles.record, pressed && controlStyles.pressed]}>
      <SymbolView
        name={recording?.kind === 'run'
          ? { ios: 'figure.run', android: 'directions_run', web: 'directions_run' }
          : { ios: 'figure.walk', android: 'directions_walk', web: 'directions_walk' }}
        tintColor={palette.ink}
        size={size.recordIcon}
        weight="semibold"
      />
    </Pressable>
  );
}
