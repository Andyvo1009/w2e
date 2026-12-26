import { SymbolView } from 'expo-symbols';
import { useState } from 'react';
import { ActivityIndicator, Pressable, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { useAuth } from '@/features/auth/session-context';
import { controlStyles } from '@/styles/components';
import { recordingStyles } from '@/styles/recording';
import { palette, size } from '@/styles/tokens';

import { ProblemMessage, useAction, withTap } from './controls';
import { MapNote } from './map-note';
import { startRecording } from './recorder';

const pointsText = 'Điểm tính theo số bước';

// Lies directly on the map, so the streets around the user stay in view.
export function StartControls({ located }: { located: boolean }) {
  const { session } = useAuth();
  const action = useAction();
  // Stays busy until the recording panel takes the place of the button.
  const [started, setStarted] = useState(false);
  const busy = action.busy || started;
  const { problem } = action;

  const start = () => action.run(async () => {
    if (!session) return;
    const result = await withTap(() => startRecording(session.user.id));
    setStarted(result === 'started');
    return result;
  });

  return (
    <>
      {(problem || !located) && (
        <MapNote>
          {problem
            ? <ProblemMessage problem={problem} />
            : <ThemedText type="small">Vị trí chỉ được lưu trong lúc ghi.</ThemedText>}
        </MapNote>
      )}
      <View accessible accessibilityLabel={pointsText} style={[recordingStyles.points, controlStyles.floating]}>
        <SymbolView name={{ ios: 'shoeprints.fill', android: 'steps', web: 'steps' }} tintColor={palette.accent} size={size.icon - 4} />
        <ThemedText type="smallBold" maxFontSizeMultiplier={1.4} style={controlStyles.shrink}>{pointsText}</ThemedText>
      </View>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={busy ? 'Đang bắt đầu…' : 'Bắt đầu'}
        accessibilityState={{ busy, disabled: busy }}
        disabled={busy}
        onPress={() => void start()}
        style={({ pressed }) => [controlStyles.floating, recordingStyles.startButton, pressed && controlStyles.pressed]}>
        {busy ? <ActivityIndicator color={palette.ink} /> : <ThemedText type="headline" numberOfLines={1}>Bắt đầu</ThemedText>}
      </Pressable>
    </>
  );
}
