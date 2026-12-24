import { useRouter } from 'expo-router';
import { ActivityIndicator, FlatList, Pressable, View } from 'react-native';

import { BackButton } from '@/components/back-button';
import { ThemedText } from '@/components/themed-text';
import { controlStyles, textStyles } from '@/styles/components';
import { screenStyles } from '@/styles/screens';
import { palette } from '@/styles/tokens';

import { Action, Heading } from './controls';
import { activityTitle, formatDistance, formatDuration, formatStart, spokenDuration } from './format';
import { recordingStyles } from './styles';
import type { Recording } from './types';
import { useActivities } from './use-activities';
import { useTrack } from './use-track';

export function ActivityList({ userID }: { userID: string }) {
  const { state, reload } = useActivities(userID);

  return (
    <FlatList
      data={state.status === 'ready' ? state.activities : []}
      keyExtractor={(activity) => activity.id}
      renderItem={({ item }) => <ActivityRow activity={item} />}
      contentContainerStyle={[screenStyles.content, recordingStyles.list]}
      ListHeaderComponent={
        <View style={recordingStyles.listHeader}>
          <BackButton />
          <Heading title="Buổi tập đã ghi" />
        </View>
      }
      ListEmptyComponent={
        state.status === 'loading' ? (
          <ActivityIndicator accessibilityLabel="Đang tải các buổi tập" color={palette.forest} />
        ) : state.status === 'error' ? (
          <View style={[screenStyles.card, recordingStyles.card]}>
            <ThemedText accessibilityRole="alert" style={textStyles.error}>Chưa thể mở các buổi tập trên điện thoại này.</ThemedText>
            <Action primary label="Thử lại" onPress={reload} />
          </View>
        ) : (
          <View style={[screenStyles.card, recordingStyles.card]}>
            <ThemedText>Chưa có buổi tập nào</ThemedText>
            <ThemedText type="small" style={textStyles.secondary}>
              Các buổi đi bộ và chạy bộ bạn ghi sẽ xuất hiện ở đây. Bản ghi chỉ được lưu trên điện thoại này.
            </ThemedText>
          </View>
        )
      }
    />
  );
}

function ActivityRow({ activity }: { activity: Recording }) {
  const router = useRouter();
  const { state } = useTrack(activity);
  const track = state.status === 'ready' ? state.track : null;
  const distance = track === null || track.lines.length === 0 ? null : formatDistance(track.meters);
  const start = formatStart(activity.startedAt);
  const title = activityTitle[activity.kind];

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={[title, start, distance, spokenDuration(activity.recordedMs)].filter(Boolean).join(', ')}
      onPress={() => router.push({ pathname: '/activities/[id]', params: { id: activity.id } })}
      style={({ pressed }) => [recordingStyles.row, pressed && controlStyles.pressed]}>
      <View style={recordingStyles.rowCopy}>
        <ThemedText type="smallBold">{title}</ThemedText>
        <ThemedText type="caption" style={textStyles.secondary}>{start}</ThemedText>
      </View>
      <View style={recordingStyles.rowValues}>
        <ThemedText type="emphasis">{distance ?? '–'}</ThemedText>
        <ThemedText type="caption" style={textStyles.secondary}>{formatDuration(activity.recordedMs)}</ThemedText>
      </View>
    </Pressable>
  );
}
