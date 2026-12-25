import { useRouter } from 'expo-router';
import { type ReactNode, useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { useAuth } from '@/features/auth/session-context';
import { controlStyles, textStyles } from '@/styles/components';
import { screenStyles } from '@/styles/screens';
import { palette } from '@/styles/tokens';

import { Action, Heading, ProblemMessage, useAction } from './controls';
import { usableAccuracy } from './distance';
import { activityName, formatDistance, formatDuration, spokenDuration } from './format';
import { finishRecording, pauseRecording, resumeRecording, startRecording } from './recorder';
import { recordingStyles } from './styles';
import { elapsedMs, type Recording, type RecordingKind, type TrackPoint } from './types';
import { useActiveRecording } from './use-active-recording';
import { useTrack } from './use-track';

const signalLostAfter = 15_000;

export function RecordingScreen() {
  const { state, reload } = useActiveRecording();

  if (state.status === 'loading') {
    return (
      <View style={recordingStyles.loading}>
        <ActivityIndicator accessibilityLabel="Đang tải" color={palette.forest} />
      </View>
    );
  }
  if (state.status === 'error') {
    return (
      <View style={[screenStyles.card, recordingStyles.card]}>
        <ThemedText accessibilityRole="alert" style={textStyles.error}>Chưa thể mở bản ghi trên điện thoại này.</ThemedText>
        <Action label="Thử lại" onPress={reload} />
      </View>
    );
  }
  return state.recording
    ? <Active key={state.recording.id} recording={state.recording} />
    : <Start />;
}

function Start() {
  const { session } = useAuth();
  const [kind, setKind] = useState<RecordingKind>('walk');
  const { busy, problem, run } = useAction();

  return (
    <>
      <Heading title="Ghi buổi tập" />
      <View accessibilityRole="radiogroup" style={recordingStyles.kinds}>
        <KindOption label="Đi bộ" selected={kind === 'walk'} onPress={() => setKind('walk')} />
        <KindOption label="Chạy bộ" selected={kind === 'run'} onPress={() => setKind('run')} />
      </View>
      <View style={[screenStyles.card, recordingStyles.card]}>
        <ThemedText type="emphasis">Vị trí chỉ được dùng khi đang ghi</ThemedText>
        <ThemedText type="small" style={textStyles.secondary}>
          Walk &amp; Earn ghi quãng đường từ lúc bạn bấm bắt đầu, kể cả khi khóa màn hình, và tắt định vị khi bạn tạm dừng hoặc kết thúc.
        </ThemedText>
        <ThemedText type="small" style={textStyles.secondary}>
          Bản ghi được lưu trên điện thoại này. Điểm của bạn vẫn tính theo số bước hằng ngày.
        </ThemedText>
      </View>
      {problem && <ProblemMessage problem={problem} />}
      <Action
        primary
        busy={busy}
        label={busy ? 'Đang bắt đầu…' : 'Bắt đầu'}
        onPress={() => void run(async () => session ? startRecording(session.user.id, kind) : undefined)}
      />
    </>
  );
}

function KindOption({ label, selected, onPress }: { label: string; selected: boolean; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityState={{ checked: selected }}
      onPress={onPress}
      style={({ pressed }) => [
        controlStyles.button,
        recordingStyles.kind,
        selected ? controlStyles.primary : controlStyles.secondary,
        pressed && controlStyles.pressed,
      ]}>
      <ThemedText type="smallBold" style={controlStyles.buttonText}>{label}</ThemedText>
    </Pressable>
  );
}

function Active({ recording }: { recording: Recording }) {
  const router = useRouter();
  const { state } = useTrack(recording);
  const track = state.status === 'ready' ? state.track : null;
  const now = useNow(recording.status === 'recording');
  const { busy, problem, run } = useAction();
  const paused = recording.status === 'paused';
  const name = activityName[recording.kind];

  const finish = () => Alert.alert(`Kết thúc ${name}?`, 'Bạn không thể ghi tiếp sau khi kết thúc.', [
    { text: 'Ghi tiếp', style: 'cancel' },
    {
      text: 'Kết thúc',
      style: 'destructive',
      onPress: () => void run(async () => {
        const finished = await finishRecording();
        if (finished) router.replace({ pathname: '/activities/[id]', params: { id: finished.id } });
      }),
    },
  ]);

  return (
    <>
      <Heading title={paused ? 'Đang tạm dừng' : `Đang ghi ${name}`} />
      <Totals ms={elapsedMs(recording, now)} meters={track?.meters ?? 0}>
        <ThemedText type="small" accessibilityLiveRegion="polite" style={recordingStyles.onForestMuted}>
          {paused ? 'Định vị đang tắt.' : signalText(track?.last ?? null, now)}
        </ThemedText>
      </Totals>
      {paused && recording.interrupted && (
        <View style={[screenStyles.card, recordingStyles.card]}>
          <ThemedText accessibilityRole="alert">Bản ghi đã bị gián đoạn</ThemedText>
          <ThemedText type="small" style={textStyles.secondary}>
            Ứng dụng đã bị đóng hoặc quyền vị trí đã bị tắt. Phần bị gián đoạn không được tính. Bạn có thể ghi tiếp hoặc kết thúc.
          </ThemedText>
        </View>
      )}
      {problem && <ProblemMessage problem={problem} />}
      <Action
        primary
        busy={busy}
        label={paused ? 'Ghi tiếp' : 'Tạm dừng'}
        onPress={() => void run(paused ? resumeRecording : pauseRecording)}
      />
      <Action busy={busy} label="Kết thúc" onPress={finish} />
    </>
  );
}

function signalText(last: TrackPoint | null, now: number) {
  if (last === null || now - last.recordedAt > signalLostAfter) return 'Đang tìm tín hiệu GPS…';
  if (last.accuracy === null || last.accuracy > usableAccuracy) return 'Tín hiệu GPS yếu. Quãng đường có thể thiếu.';
  return 'Tín hiệu GPS tốt.';
}

function Totals({ ms, meters, children }: { ms: number; meters: number; children: ReactNode }) {
  return (
    <View style={[screenStyles.card, recordingStyles.timer]}>
      <View accessible accessibilityLabel={`Thời gian ${spokenDuration(ms)}`}>
        <ThemedText type="small" style={recordingStyles.onForestMuted}>Thời gian</ThemedText>
        <ThemedText type="display" numberOfLines={1} adjustsFontSizeToFit style={recordingStyles.onForest}>{formatDuration(ms)}</ThemedText>
      </View>
      <View accessible>
        <ThemedText type="small" style={recordingStyles.onForestMuted}>Quãng đường</ThemedText>
        <ThemedText type="title" style={recordingStyles.onForest}>{formatDistance(meters)}</ThemedText>
      </View>
      {children}
    </View>
  );
}

function useNow(ticking: boolean) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!ticking) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [ticking]);
  return now;
}
