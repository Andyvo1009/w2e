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
import type { Recording, SavedCopy } from './types';
import { averagePace, hasDistance, hasRoute, type Track, useTrack } from './use-track';

// Finding the first GPS signal takes a while, so a short time without it is normal.
const notableGap = 60_000;

export function ActivityDetail({ userID, id }: { userID: string; id: string }) {
  return <SavedActivity userID={userID} id={id}>{(activity) => <Activity userID={userID} activity={activity} />}</SavedActivity>;
}

// Where the recording is, for the text under its numbers.
function storageText({ upload, saved }: Recording) {
  if (saved) return 'Bản ghi được sao lưu trên Dibo, không có trên điện thoại này.';
  if (upload === 'uploaded') return 'Bản ghi được lưu trên điện thoại này và đã sao lưu lên Dibo.';
  if (upload === 'pending') return 'Bản ghi được lưu trên điện thoại này và đang chờ sao lưu.';
  return upload === 'kept' ? 'Bản ghi chỉ được lưu trên điện thoại này.' : 'Bản ghi được lưu trên điện thoại này.';
}

function deletionText({ upload }: Recording) {
  if (upload === 'kept' || upload === 'new') return 'Bản ghi sẽ bị xóa khỏi điện thoại và không thể khôi phục.';
  return 'Bản ghi và bản sao trên Dibo sẽ bị xóa và không thể khôi phục. Nếu đang mất mạng, bản sao sẽ được xóa khi bạn mở lại ứng dụng lúc có mạng.';
}

function Activity({ userID, activity }: { userID: string; activity: Recording }) {
  const router = useRouter();
  const { state, reload } = useTrack(activity);
  const { busy, problem, run } = useAction();
  const track = state.status === 'ready' ? state.track : null;
  // The track once it is known to have a distance. A saved copy can have one without a route.
  const measured = track && hasDistance(track) ? track : null;
  const pace = measured && averagePace(activity.recordedMs, measured);

  const remove = () => Alert.alert('Xóa bản ghi này?', deletionText(activity), [
    { text: 'Giữ lại', style: 'cancel' },
    {
      text: 'Xóa',
      style: 'destructive',
      onPress: () => void run(async () => {
        await deleteRecording(userID, activity.id);
        router.back();
      }),
    },
  ]);

  return (
    <>
      <Heading title={activityTitle[activity.kind]} subtitle={formatStart(activity.startedAt)} />
      {state.status === 'loading' && <Loading label="Đang tải buổi tập" />}
      {state.status === 'error' && <Failed onRetry={reload} />}
      {track && <Route track={track} saved={activity.saved} />}
      <View>
        <Stat large label="Quãng đường" value={measured && formatDistance(measured.meters)} />
        <View style={screenStyles.divider} />
        <View style={recordingStyles.stats}>
          <Stat label="Thời gian" value={formatDuration(activity.recordedMs)} spoken={spokenDuration(activity.recordedMs)} />
          <Stat label="Nhịp độ trung bình" value={pace === null ? null : formatPace(pace)} spoken={pace === null ? undefined : spokenPace(pace)} />
        </View>
      </View>
      <ThemedText type="small" style={textStyles.secondary}>
        {measured && 'Quãng đường và nhịp độ là ước tính từ GPS. '}
        {storageText(activity)}
      </ThemedText>
      {problem && <ProblemMessage problem={problem} />}
      <View style={screenStyles.tight}>
        {track && hasRoute(track) && (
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

function Route({ track, saved }: { track: Track; saved?: SavedCopy }) {
  if (saved?.route === 'deleted') {
    return (
      <Message
        title="Đường đi đã hết hạn lưu"
        body="Dibo xóa đường đi 90 ngày sau buổi tập. Quãng đường và thời gian vẫn được giữ."
      />
    );
  }
  if (!hasRoute(track)) {
    return (
      <Message
        title="Không có quãng đường để hiển thị"
        body={track.last === null && !saved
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
