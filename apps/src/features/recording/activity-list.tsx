import { useRouter } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { FlatList, Pressable, View } from 'react-native';

import { BackButton } from '@/components/back-button';
import { TextAction } from '@/components/button';
import { Chevron } from '@/components/chevron';
import { Heading } from '@/components/heading';
import { Loading } from '@/components/loading';
import { Message } from '@/components/message';
import { ThemedText } from '@/components/themed-text';
import { controlStyles, textStyles } from '@/styles/components';
import { historyStyles } from '@/styles/recording';
import { screenStyles } from '@/styles/screens';
import { palette, size } from '@/styles/tokens';

import { activityTitle, formatDistance, formatDuration, formatWeekday, kindOf, spokenDuration } from './format';
import { RouteShape } from './route-shape';
import type { Recording } from './types';
import { useActivities } from './use-activities';
import { averagePace, hasDistance, hasRoute, useTrack } from './use-track';
import { useWeek } from './use-week';
import { WeekCard } from './week-card';

export function ActivityList({ userID }: { userID: string }) {
  const { state, reload } = useActivities(userID);
  const activities = state.status === 'ready' ? state.activities : null;
  const week = useWeek(activities);
  const saved = state.status === 'ready' ? state.saved : null;
  const filled = activities !== null && activities.length > 0;

  return (
    <FlatList
      data={activities ?? []}
      keyExtractor={(activity) => activity.id}
      renderItem={({ item }) => <ActivityRow activity={item} />}
      contentContainerStyle={[screenStyles.content, screenStyles.list]}
      ListHeaderComponentStyle={!filled && screenStyles.emptyListHeader}
      ListHeaderComponent={
        <View style={screenStyles.listHeader}>
          <BackButton />
          <Heading title="Lịch sử buổi tập" />
          {filled && week && <WeekCard week={week} />}
          {filled && <ThemedText accessibilityRole="header" type="section">Hoạt động gần đây</ThemedText>}
        </View>
      }
      ListEmptyComponent={
        state.status === 'loading' || saved === 'loading' ? (
          <Loading label="Đang tải các buổi tập" />
        ) : state.status === 'error' ? (
          <Message alert title="Chưa thể mở các buổi tập trên điện thoại này." action="Thử lại" onPress={reload} />
        ) : saved === 'error' ? (
          <Message
            alert
            title="Chưa thể tải các buổi tập đã sao lưu."
            body="Điện thoại này chưa có buổi tập nào. Hãy kiểm tra kết nối rồi thử lại."
            action="Thử lại"
            onPress={reload}
          />
        ) : (
          <Message
            title="Chưa có buổi tập nào"
            body="Các buổi đi bộ và chạy bộ bạn ghi sẽ xuất hiện ở đây."
          />
        )
      }
      ListFooterComponent={filled && saved === 'error' ? (
        <View>
          <ThemedText type="small" style={textStyles.secondary}>Chưa tải được các buổi tập chỉ có trên Dibo.</ThemedText>
          <TextAction label="Thử lại" onPress={reload} />
        </View>
      ) : undefined}
    />
  );
}

function ActivityRow({ activity }: { activity: Recording }) {
  const router = useRouter();
  const { state } = useTrack(activity);
  const track = state.status === 'ready' && hasDistance(state.track) ? state.track : null;
  const distance = track && formatDistance(track.meters);
  const pace = track && averagePace(activity.recordedMs, track);
  const title = `${activityTitle(pace)} ${formatWeekday(activity.startedAt)}`;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={[title, distance, spokenDuration(activity.recordedMs)].filter(Boolean).join(', ')}
      onPress={() => router.push({ pathname: '/activities/[id]', params: { id: activity.id } })}
      style={({ pressed }) => [historyStyles.activity, pressed && controlStyles.pressed]}>
      <View style={historyStyles.route}>
        {track && hasRoute(track) ? (
          <RouteShape lines={track.lines} side={size.smallRoute} thickness={size.smallRouteLine} color={palette.accent} />
        ) : (
          <SymbolView
            name={kindOf(pace) === 'run'
              ? { ios: 'figure.run', android: 'directions_run', web: 'directions_run' }
              : { ios: 'figure.walk', android: 'directions_walk', web: 'directions_walk' }}
            tintColor={palette.secondary}
            size={size.icon}
          />
        )}
      </View>
      <View style={screenStyles.flex}>
        <ThemedText type="headline">{distance ?? '–'}</ThemedText>
        <ThemedText type="small" style={textStyles.secondary}>{title}</ThemedText>
      </View>
      <ThemedText type="small" style={[textStyles.secondary, textStyles.tabular]}>{formatDuration(activity.recordedMs)}</ThemedText>
      <Chevron />
    </Pressable>
  );
}
