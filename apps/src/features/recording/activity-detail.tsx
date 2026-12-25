import { useRouter } from 'expo-router';
import { Alert, View } from 'react-native';

import { Button } from '@/components/button';
import { Heading } from '@/components/heading';
import { Loading } from '@/components/loading';
import { Message } from '@/components/message';
import { ThemedText } from '@/components/themed-text';
import { textStyles } from '@/styles/components';
import { recordingStyles } from '@/styles/recording';
import { screenStyles } from '@/styles/screens';

import { ProblemMessage, useAction } from './controls';
import { activityTitle, formatDistance, formatDuration, formatPace, formatStart, spokenDuration, spokenPace } from './format';
import { deleteRecording } from './recorder';
import { RouteMap } from './route-map';
import { Failed, SavedActivity } from './saved-activity';
import { Stat } from './stat';
import type { Recording } from './types';
import { averagePace, hasRoute, type Track, useTrack } from './use-track';

// Finding the first GPS signal takes a while, so a short time without it is normal.
const notableGap = 60_000;

export function ActivityDetail({ userID, id }: { userID: string; id: string }) {
  return <SavedActivity userID={userID} id={id}>{(activity) => <Activity activity={activity} />}</SavedActivity>;
}

function Activity({ activity }: { activity: Recording }) {
  const router = useRouter();
  const { state, reload } = useTrack(activity);
  const { busy, problem, run } = useAction();
  const track = state.status === 'ready' ? state.track : null;
  // The track once it is known to have a route.
  const route = track && hasRoute(track) ? track : null;
  const pace = route && averagePace(activity.recordedMs, route);

  const remove = () => Alert.alert('Xóa bản ghi này?', 'Quãng đường sẽ bị xóa khỏi điện thoại và không thể khôi phục.', [
    { text: 'Giữ lại', style: 'cancel' },
    {
      text: 'Xóa',
      style: 'destructive',
      onPress: () => void run(async () => {
        await deleteRecording(activity.id);
        router.back();
      }),
    },
  ]);

  return (
    <>
      <Heading title={activityTitle[activity.kind]} subtitle={formatStart(activity.startedAt)} />
      {state.status === 'loading' && <Loading label="Đang tải buổi tập" />}
      {state.status === 'error' && <Failed onRetry={reload} />}
      {track && <Route track={track} />}
      <View>
        <Stat large label="Quãng đường" value={route && formatDistance(route.meters)} />
        <View style={screenStyles.divider} />
        <View style={recordingStyles.stats}>
          <Stat label="Thời gian" value={formatDuration(activity.recordedMs)} spoken={spokenDuration(activity.recordedMs)} />
          <Stat label="Nhịp độ trung bình" value={pace === null ? null : formatPace(pace)} spoken={pace === null ? undefined : spokenPace(pace)} />
        </View>
      </View>
      <ThemedText type="small" style={textStyles.secondary}>
        {route
          ? 'Quãng đường và nhịp độ là ước tính từ GPS. Bản ghi chỉ được lưu trên điện thoại này.'
          : 'Bản ghi chỉ được lưu trên điện thoại này.'}
      </ThemedText>
      {problem && <ProblemMessage problem={problem} />}
      <View style={screenStyles.tight}>
        {route && (
          <Button
            label="Chia sẻ buổi tập"
            onPress={() => router.push({ pathname: '/activities/[id]/share', params: { id: activity.id } })}
          />
        )}
        <Button variant="destructive" busy={busy} label="Xóa bản ghi" onPress={remove} />
      </View>
    </>
  );
}

function Route({ track }: { track: Track }) {
  if (!hasRoute(track)) {
    return (
      <Message
        title="Không có quãng đường để hiển thị"
        body={track.last === null
          ? 'Điện thoại không nhận được tín hiệu GPS trong buổi tập này. Thời gian vẫn được lưu.'
          : 'Tín hiệu GPS quá yếu hoặc bạn gần như không di chuyển. Thời gian vẫn được lưu.'}
      />
    );
  }
  return (
    <>
      <RouteMap lines={track.lines} label={`Bản đồ quãng đường, ${formatDistance(track.meters)}`} />
      {track.withoutSignalMs > notableGap && (
        <ThemedText type="small" style={textStyles.secondary}>
          {`Mất tín hiệu GPS khoảng ${Math.round(track.withoutSignalMs / 60_000)} phút, nên quãng đường có thể thiếu.`}
        </ThemedText>
      )}
    </>
  );
}
