import { useRouter } from 'expo-router';
import { ActivityIndicator, Alert, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { textStyles } from '@/styles/components';
import { screenStyles } from '@/styles/screens';
import { palette } from '@/styles/tokens';

import { Action, Heading, ProblemMessage, useAction } from './controls';
import { activityTitle, formatDistance, formatDuration, formatStart, paceOf, spokenDuration } from './format';
import { deleteRecording } from './recorder';
import { RouteMap } from './route-map';
import { recordingStyles } from './styles';
import type { Recording } from './types';
import { useActivities } from './use-activities';
import { type Track, useTrack } from './use-track';

// Finding the first GPS signal takes a while, so a short time without it is normal.
const notableGap = 60_000;

export function ActivityDetail({ userID, id }: { userID: string; id: string }) {
  const { state, reload } = useActivities(userID);

  if (state.status === 'loading') return <Loading />;
  if (state.status === 'error') return <Failed onRetry={reload} />;
  const activity = state.activities.find((candidate) => candidate.id === id);
  if (!activity) return <ThemedText accessibilityRole="alert">Không tìm thấy buổi tập này trên điện thoại.</ThemedText>;
  return <Activity activity={activity} />;
}

function Activity({ activity }: { activity: Recording }) {
  const router = useRouter();
  const { state, reload } = useTrack(activity);
  const { busy, problem, run } = useAction();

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
      {state.status === 'ready' && <Route track={state.track} />}
      <Stats ms={activity.recordedMs} track={state.status === 'ready' ? state.track : null} />
      <ThemedText type="small" style={textStyles.secondary}>Bản ghi chỉ được lưu trên điện thoại này.</ThemedText>
      {problem && <ProblemMessage problem={problem} />}
      <Action busy={busy} label="Xóa bản ghi" onPress={remove} />
    </>
  );
}

function Route({ track }: { track: Track }) {
  if (track.lines.length === 0) {
    return (
      <View style={[screenStyles.card, recordingStyles.card, recordingStyles.noMap]}>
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

function Stats({ ms, track }: { ms: number; track: Track | null }) {
  const hasRoute = track !== null && track.lines.length > 0;
  // The way taken without GPS is unknown, so the pace covers only the part with a signal.
  const pace = hasRoute ? paceOf(ms - track.withoutSignalMs, track.meters - track.gapMeters) : null;

  return (
    <View style={[screenStyles.card, recordingStyles.timer]}>
      <Stat label="Quãng đường" value={hasRoute ? formatDistance(track.meters) : null} large />
      <View style={recordingStyles.stats}>
        <Stat label="Thời gian" value={formatDuration(ms)} spoken={spokenDuration(ms)} />
        <Stat
          label="Nhịp độ trung bình"
          value={pace === null ? null : `${formatDuration(pace)} /km`}
          spoken={pace === null ? undefined : `${spokenDuration(pace)} mỗi ki lô mét`}
        />
      </View>
      {hasRoute && <ThemedText type="small" style={recordingStyles.onForestMuted}>Quãng đường và nhịp độ là ước tính từ GPS.</ThemedText>}
    </View>
  );
}

type StatProps = { label: string; value: string | null; spoken?: string; large?: boolean };

function Stat({ label, value, spoken, large = false }: StatProps) {
  return (
    <View accessible accessibilityLabel={`${label}: ${value === null ? 'chưa có' : spoken ?? value}`} style={!large && recordingStyles.stat}>
      <ThemedText type="small" style={recordingStyles.onForestMuted}>{label}</ThemedText>
      <ThemedText type={large ? 'title' : 'emphasis'} numberOfLines={1} adjustsFontSizeToFit style={recordingStyles.onForest}>
        {value ?? '–'}
      </ThemedText>
    </View>
  );
}

function Loading() {
  return <ActivityIndicator accessibilityLabel="Đang tải buổi tập" color={palette.forest} />;
}

function Failed({ onRetry }: { onRetry: () => void }) {
  return (
    <View style={[screenStyles.card, recordingStyles.card]}>
      <ThemedText accessibilityRole="alert" style={textStyles.error}>Chưa thể mở buổi tập trên điện thoại này.</ThemedText>
      <Action primary label="Thử lại" onPress={onRetry} />
    </View>
  );
}
