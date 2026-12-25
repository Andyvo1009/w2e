import { useRouter } from 'expo-router';
import { SymbolView, type SymbolViewProps } from 'expo-symbols';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, View } from 'react-native';
import Animated from 'react-native-reanimated';

import { CrossFade, glide } from '@/components/motion';
import { ThemedText } from '@/components/themed-text';
import { useReducedMotion } from '@/components/use-reduced-motion';
import { useAuth } from '@/features/auth/session-context';
import { controlStyles, textStyles } from '@/styles/components';
import { recordingStyles } from '@/styles/recording';
import { screenStyles } from '@/styles/screens';
import { palette, size } from '@/styles/tokens';

import { Action, ProblemMessage, useAction } from './controls';
import { linesToLatest } from './distance';
import { activityName, activityTitle, formatDistance, formatDuration, spokenDuration } from './format';
import { MapScreen } from './map-screen';
import { finishRecording, pauseRecording, resumeRecording, startRecording } from './recorder';
import { SignalIcon } from './signal-icon';
import { elapsedMs, type Recording, type RecordingKind } from './types';
import { useActiveRecording } from './use-active-recording';
import { useTrack } from './use-track';
import { useWarmUp } from './use-warm-up';

const kindIcon: Record<RecordingKind, SymbolViewProps['name']> = {
  walk: { ios: 'figure.walk', android: 'directions_walk', web: 'directions_walk' },
  run: { ios: 'figure.run', android: 'directions_run', web: 'directions_run' },
};

export function RecordingScreen() {
  const { state, reload } = useActiveRecording();
  const recording = state.status === 'ready' ? state.recording : null;
  const { searching, position } = useWarmUp(state.status === 'ready' && recording === null);
  const { state: trackState } = useTrack(recording);
  const track = recording !== null && trackState.status === 'ready' ? trackState.track : null;
  const live = recording === null ? searching : recording.status === 'recording';
  const now = useNow(live);

  if (state.status === 'loading') {
    return (
      <View style={recordingStyles.loading}>
        <ActivityIndicator accessibilityLabel="Đang tải" color={palette.forest} />
      </View>
    );
  }
  if (state.status === 'error') {
    return (
      <MapScreen title="Ghi buổi tập" panel="error" lines={[]} place={null} live={false}>
        <ThemedText accessibilityRole="alert" style={textStyles.error}>Chưa thể mở bản ghi trên điện thoại này.</ThemedText>
        <Action label="Thử lại" onPress={reload} />
      </MapScreen>
    );
  }
  // One map for before and during the recording, so it does not load again on start.
  return (
    <MapScreen
      title={titleOf(recording)}
      panel={recording ? 'active' : 'start'}
      signal={live ? <SignalIcon last={track?.last ?? position} now={now} /> : undefined}
      lines={track ? linesToLatest(track) : []}
      place={track?.latest ?? track?.last ?? position}
      live={live}>
      {recording ? <Active recording={recording} meters={track?.meters ?? 0} now={now} /> : <Start />}
    </MapScreen>
  );
}

function titleOf(recording: Recording | null) {
  if (recording === null) return 'Ghi buổi tập';
  return recording.status === 'paused' ? 'Đang tạm dừng' : activityTitle[recording.kind];
}

function Start() {
  const { session } = useAuth();
  const [kind, setKind] = useState<RecordingKind>('walk');
  const { busy, problem, run } = useAction();

  return (
    <>
      <View accessibilityRole="radiogroup" style={recordingStyles.kinds}>
        <KindHighlight kind={kind} />
        <KindOption kind="walk" selected={kind === 'walk'} onPress={() => setKind('walk')} />
        <KindOption kind="run" selected={kind === 'run'} onPress={() => setKind('run')} />
      </View>
      {problem && <ProblemMessage problem={problem} />}
      <Action
        primary
        busy={busy}
        label={busy ? 'Đang bắt đầu…' : 'Bắt đầu'}
        onPress={() => void run(async () => session ? startRecording(session.user.id, kind) : undefined)}
      />
      <ThemedText type="small" style={textStyles.secondary}>
        Vị trí chỉ được lưu khi đang ghi, kể cả lúc khóa màn hình.
      </ThemedText>
    </>
  );
}

// The white pill behind the selected option.
function KindHighlight({ kind }: { kind: RecordingKind }) {
  const style = [recordingStyles.kindHighlight, kind === 'run' && recordingStyles.kindHighlightEnd];
  return (
    <View pointerEvents="none" style={recordingStyles.kindTrack}>
      {useReducedMotion() ? <CrossFade id={kind} style={style} /> : <Animated.View layout={glide} style={style} />}
    </View>
  );
}

function KindOption({ kind, selected, onPress }: { kind: RecordingKind; selected: boolean; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityLabel={activityTitle[kind]}
      accessibilityState={{ checked: selected }}
      onPress={onPress}
      style={({ pressed }) => [recordingStyles.kind, pressed && controlStyles.pressed]}>
      <SymbolView name={kindIcon[kind]} tintColor={palette.forest} size={size.tabIcon} />
      <ThemedText type="smallBold">{activityTitle[kind]}</ThemedText>
    </Pressable>
  );
}

function Active({ recording, meters, now }: { recording: Recording; meters: number; now: number }) {
  const router = useRouter();
  const { busy, problem, run } = useAction();
  const paused = recording.status === 'paused';

  const finish = () => Alert.alert(`Kết thúc ${activityName[recording.kind]}?`, 'Bạn không thể ghi tiếp sau khi kết thúc.', [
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
      <View style={recordingStyles.stats}>
        <Total label="Thời gian" value={formatDuration(elapsedMs(recording, now))} spoken={spokenDuration(elapsedMs(recording, now))} />
        <Total label="Quãng đường" value={formatDistance(meters)} />
      </View>
      {paused && recording.interrupted && (
        <View>
          <ThemedText type="smallBold" accessibilityRole="alert">Bản ghi đã bị gián đoạn</ThemedText>
          <ThemedText type="small" style={textStyles.secondary}>
            Ứng dụng đã bị đóng hoặc quyền vị trí đã bị tắt. Phần bị gián đoạn không được tính. Bạn có thể ghi tiếp hoặc kết thúc.
          </ThemedText>
        </View>
      )}
      {problem && <ProblemMessage problem={problem} />}
      <View style={recordingStyles.actions}>
        <View style={recordingStyles.action}>
          <Action busy={busy} label="Kết thúc" onPress={finish} />
        </View>
        <View style={recordingStyles.action}>
          <Action
            primary
            fadeLabel
            busy={busy}
            label={paused ? 'Ghi tiếp' : 'Tạm dừng'}
            onPress={() => void run(paused ? resumeRecording : pauseRecording)}
          />
        </View>
      </View>
    </>
  );
}

function Total({ label, value, spoken = value }: { label: string; value: string; spoken?: string }) {
  return (
    <View accessible accessibilityLabel={`${label}: ${spoken}`} style={screenStyles.flex}>
      <ThemedText type="title" numberOfLines={1} adjustsFontSizeToFit style={textStyles.tabular}>{value}</ThemedText>
      <ThemedText type="small" style={textStyles.secondary}>{label}</ThemedText>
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
