import type { ReactNode } from 'react';
import { ActivityIndicator, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { textStyles } from '@/styles/components';
import { screenStyles } from '@/styles/screens';
import { palette } from '@/styles/tokens';

import { Action } from './controls';
import { recordingStyles } from './styles';
import type { Recording } from './types';
import { useActivities } from './use-activities';

type SavedActivityProps = { userID: string; id: string; children: (activity: Recording) => ReactNode };

// Finds one of the user's finished recordings, and says so when it is not on this phone.
export function SavedActivity({ userID, id, children }: SavedActivityProps) {
  const { state, reload } = useActivities(userID);

  if (state.status === 'loading') return <Loading />;
  if (state.status === 'error') return <Failed onRetry={reload} />;
  const activity = state.activities.find((candidate) => candidate.id === id);
  if (!activity) return <ThemedText accessibilityRole="alert">Không tìm thấy buổi tập này trên điện thoại.</ThemedText>;
  return children(activity);
}

export function Loading() {
  return <ActivityIndicator accessibilityLabel="Đang tải buổi tập" color={palette.forest} />;
}

export function Failed({ onRetry }: { onRetry: () => void }) {
  return (
    <View style={[screenStyles.card, recordingStyles.card]}>
      <ThemedText accessibilityRole="alert" style={textStyles.error}>Chưa thể mở buổi tập trên điện thoại này.</ThemedText>
      <Action primary label="Thử lại" onPress={onRetry} />
    </View>
  );
}
