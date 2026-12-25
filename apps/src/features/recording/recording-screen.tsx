import { useRouter } from 'expo-router';
import { SymbolView, type SymbolViewProps } from 'expo-symbols';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { useAuth } from '@/features/auth/session-context';
import { controlStyles, textStyles } from '@/styles/components';
import { recordingStyles } from '@/styles/recording';
import { screenStyles } from '@/styles/screens';
import { palette, size } from '@/styles/tokens';

import { Action, Heading, ProblemMessage, useAction } from './controls';
import { linesToLatest } from './distance';
import { activityName, activityTitle, formatDistance, formatDuration, spokenDuration } from './format';
import { LiveMap } from './live-map';
import { finishRecording, pauseRecording, resumeRecording, startRecording } from './recorder';
import { SignalIcon } from './signal-icon';
import { elapsedMs, type Position, type Recording, type RecordingKind } from './types';
import { useActiveRecording } from './use-active-recording';
import { useTrack } from './use-track';
import { useWarmUp } from './use-warm-up';

const kindIcon: Record<RecordingKind, SymbolViewProps['name']> = {
  walk: { ios: 'figure.walk', android: 'directions_walk', web: 'directions_walk' },
  run: { ios: 'figure.run', android: 'directions_run', web: 'directions_run' },
};

export function RecordingScreen() {
  const { state, reload } = useActiveRecording();
  const { searching, position } = useWarmUp(state.status === 'ready' && state.recording === null);

  if (state.status === 'loading') {
    return (
      <View style={recordingStyles.loading}>
        <ActivityIndicator accessibilityLabel="Đang tải" color={palette.forest} />
      </View>
    );
  }
  if (state.status === 'error') {
    return (
      <View style={[screenStyles.card, screenStyles.spaced]}>
        <ThemedText accessibilityRole="alert" style={textStyles.error}>Chưa thể mở bản ghi trên điện thoại này.</ThemedText>
        <Action label="Thử lại" onPress={reload} />
      </View>
    );
  }
  return state.recording
    ? <Active key={state.recording.id} recording={state.recording} startedNear={position} />
    : <Start searching={searching} position={position} />;
}

function Start({ searching, position }: { searching: boolean; position: Position | null }) {
  const { session } = useAuth();
  const [kind, setKind] = useState<RecordingKind>('walk');
  const { busy, problem, run } = useAction();
  const now = useNow(searching);

  return (
    <>
      <Heading title="Ghi buổi tập">
        {searching && <SignalIcon last={position} now={now} />}
      </Heading>
      {searching && <LiveMap lines={[]} place={position} live />}
      <View accessibilityRole="radiogroup" style={recordingStyles.kinds}>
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

function KindOption({ kind, selected, onPress }: { kind: RecordingKind; selected: boolean; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityLabel={activityTitle[kind]}
      accessibilityState={{ checked: selected }}
      onPress={onPress}
      style={({ pressed }) => [recordingStyles.kind, selected && recordingStyles.kindSelected, pressed && controlStyles.pressed]}>
      <SymbolView name={kindIcon[kind]} tintColor={palette.forest} size={size.tabIcon} />
      <ThemedText type="smallBold">{activityTitle[kind]}</ThemedText>
    </Pressable>
  );
}

function Active({ recording, startedNear }: { recording: Recording; startedNear: Position | null }) {
  const router = useRouter();
  const { state } = useTrack(recording);
  const track = state.status === 'ready' ? state.track : null;
  const now = useNow(recording.status === 'recording');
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
      <Heading title={paused ? 'Đang tạm dừng' : activityTitle[recording.kind]}>
        {!paused && <SignalIcon last={track?.last ?? startedNear} now={now} />}
      </Heading>
      <LiveMap lines={track ? linesToLatest(track) : []} place={track?.latest ?? track?.last ?? startedNear} live={!paused} />
      <View style={recordingStyles.stats}>
        <Total label="Thời gian" value={formatDuration(elapsedMs(recording, now))} spoken={spokenDuration(elapsedMs(recording, now))} />
        <Total label="Quãng đường" value={formatDistance(track?.meters ?? 0)} />
      </View>
      {paused && recording.interrupted && (
        <View style={[screenStyles.card, screenStyles.spaced]}>
          <ThemedText accessibilityRole="alert">Bản ghi đã bị gián đoạn</ThemedText>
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
