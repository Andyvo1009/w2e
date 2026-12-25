import { useRouter } from 'expo-router';
import { Alert, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { textStyles } from '@/styles/components';
import { recordingStyles } from '@/styles/recording';
import { screenStyles } from '@/styles/screens';

import { Action, Heading, ProblemMessage, useAction } from './controls';
import { activityTitle, formatDistance, formatStart } from './format';
import { deleteRecording } from './recorder';
import { RouteMap } from './route-map';
import { Failed, Loading, SavedActivity } from './saved-activity';
import { Stats } from './stats';
import type { Recording } from './types';
import { type Track, useTrack } from './use-track';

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
  const hasRoute = track !== null && track.lines.length > 0;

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
      <View>
        <Heading title={activityTitle[activity.kind]} />
        <ThemedText type="small" style={textStyles.secondary}>{formatStart(activity.startedAt)}</ThemedText>
      </View>
      {state.status === 'loading' && <Loading />}
      {state.status === 'error' && <Failed onRetry={reload} />}
      {track && <Route track={track} />}
      <View style={[screenStyles.card, screenStyles.forest, screenStyles.spaced]}>
        <Stats ms={activity.recordedMs} track={track} />
        {hasRoute && <ThemedText type="small" style={textStyles.onForestMuted}>Quãng đường và nhịp độ là ước tính từ GPS.</ThemedText>}
      </View>
      <ThemedText type="small" style={textStyles.secondary}>Bản ghi chỉ được lưu trên điện thoại này.</ThemedText>
      {problem && <ProblemMessage problem={problem} />}
      {hasRoute && (
        <Action
          primary
          label="Chia sẻ buổi tập"
          onPress={() => router.push({ pathname: '/activities/[id]/share', params: { id: activity.id } })}
        />
      )}
      <Action busy={busy} label="Xóa bản ghi" onPress={remove} />
    </>
  );
}

function Route({ track }: { track: Track }) {
  if (track.lines.length === 0) {
    return (
      <View style={[screenStyles.card, screenStyles.spaced, recordingStyles.noMap]}>
        <ThemedText>Không có quãng đường để hiển thị</ThemedText>
        <ThemedText type="small" style={textStyles.secondary}>
          {track.last === null
            ? 'Điện thoại không nhận được tín hiệu GPS trong buổi tập này. Thời gian vẫn được lưu.'
            : 'Tín hiệu GPS quá yếu hoặc bạn gần như không di chuyển. Thời gian vẫn được lưu.'}
        </ThemedText>
      </View>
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
