import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { Alert, ScrollView, useWindowDimensions, View } from 'react-native';
import Animated from 'react-native-reanimated';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

import { BackButton } from '@/components/back-button';
import { Button } from '@/components/button';
import { Fact } from '@/components/fact';
import { haptics } from '@/components/haptics';
import { Heading } from '@/components/heading';
import { HoldButton } from '@/components/hold-button';
import { Loading } from '@/components/loading';
import { Message } from '@/components/message';
import { CrossFade, glide } from '@/components/motion';
import { Segmented } from '@/components/segmented';
import { ThemedText } from '@/components/themed-text';
import { useReducedMotion } from '@/components/use-reduced-motion';
import { useAuth } from '@/features/auth/session-context';
import { controlStyles, textStyles } from '@/styles/components';
import { recordingStyles } from '@/styles/recording';
import { screenStyles } from '@/styles/screens';
import { size, spacing } from '@/styles/tokens';

import { ProblemMessage, useAction } from './controls';
import { linesToLatest } from './distance';
import { activityName, activityStatus, activityTitle, formatDistance, formatDuration, formatPace, paceOf, spokenDuration, spokenPace } from './format';
import { hasMap } from './has-map';
import { LiveMap } from './live-map';
import { finishRecording, pauseRecording, resumeRecording, startRecording } from './recorder';
import { signalName, signalOf, signalText, tooFastText } from './signal';
import { Stat } from './stat';
import { elapsedMs, type Position, type Recording, type RecordingKind, type StartResult } from './types';
import { useActiveRecording } from './use-active-recording';
import { useTrack } from './use-track';
import { useWarmUp } from './use-warm-up';

const kinds: { value: RecordingKind; label: string }[] = [
  { value: 'walk', label: activityTitle.walk },
  { value: 'run', label: activityTitle.run },
];

// Lets the user feel that it worked without looking at the screen.
async function withTap(action: () => Promise<StartResult | void>) {
  const result = await action();
  if (!result || result === 'started') haptics.tap();
  return result;
}

export function RecordingScreen() {
  const { state, reload } = useActiveRecording();
  const { searching, position } = useWarmUp(state.status === 'ready' && state.recording === null);

  if (state.status === 'ready' && state.recording) {
    return <Active key={state.recording.id} recording={state.recording} startedNear={position} />;
  }
  return (
    <SafeAreaView style={screenStyles.screen}>
      <ScrollView contentContainerStyle={[screenStyles.content, screenStyles.fill]}>
        <BackButton />
        {state.status === 'loading' && <Loading label="Đang tải" />}
        {state.status === 'error' && (
          <Message alert title="Chưa thể mở bản ghi trên điện thoại này." action="Thử lại" onPress={reload} />
        )}
        {state.status === 'ready' && <Start searching={searching} position={position} />}
      </ScrollView>
    </SafeAreaView>
  );
}

function Start({ searching, position }: { searching: boolean; position: Position | null }) {
  const { session } = useAuth();
  const [kind, setKind] = useState<RecordingKind>('walk');
  const { busy, problem, run } = useAction();
  const now = useNow(searching);

  return (
    <>
      <Heading title={`Sẵn sàng ${activityTitle[kind].toLocaleLowerCase('vi-VN')}`} subtitle="Vị trí chỉ được lưu từ lúc bạn bấm Bắt đầu đến khi tạm dừng hoặc kết thúc." />
      {hasMap && (
        <View style={recordingStyles.map}>
          {searching ? (
            <LiveMap lines={[]} place={position} live />
          ) : (
            <View style={[recordingStyles.mapFill, recordingStyles.mapEmpty]}>
              <ThemedText type="small" style={[textStyles.center, textStyles.secondary]}>
                Bản đồ sẽ hiện sau khi bạn cho phép dùng vị trí. Bấm Bắt đầu để chọn.
              </ThemedText>
            </View>
          )}
        </View>
      )}
      <Segmented options={kinds} selected={kind} onSelect={setKind} />
      <View>
        <Fact label="Tín hiệu GPS" value={searching ? signalName[signalOf(position, now)] : 'Chưa bật'} />
        <Fact label="Khi khóa màn hình" value="Vẫn ghi tiếp" />
        <Fact label="Điểm thưởng" value="Tính theo số bước" />
      </View>
      <View style={screenStyles.bottom}>
        {problem && <ProblemMessage problem={problem} />}
        <Button
          busy={busy}
          label={busy ? 'Đang bắt đầu…' : 'Bắt đầu'}
          onPress={() => void run(async () => session ? withTap(() => startRecording(session.user.id, kind)) : undefined)}
        />
      </View>
    </>
  );
}

function Active({ recording, startedNear }: { recording: Recording; startedNear: Position | null }) {
  const { top, bottom } = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const { state } = useTrack(recording);
  const [panelHeight, setPanelHeight] = useState(0);
  const track = state.status === 'ready' ? state.track : null;
  const paused = recording.status === 'paused';
  const now = useNow(!paused);
  const status = activityStatus(recording);
  const signal = signalOf(track?.last ?? startedNear, now);
  const panelBottom = Math.max(bottom, spacing.md);
  const barTop = top + spacing.sm;
  const layout = useReducedMotion() ? undefined : glide;

  return (
    <View style={recordingStyles.liveScreen}>
      <LiveMap
        lines={track ? linesToLatest(track) : []}
        place={(track?.tooFast ? null : track?.latest) ?? track?.last ?? startedNear}
        live={!paused}
        covered={{ top: barTop + size.minTouch, bottom: panelHeight + panelBottom }}
      />
      <View pointerEvents="box-none" style={[recordingStyles.top, { top: barTop }]}>
        <BackButton floating />
        <Animated.View layout={layout} style={[recordingStyles.status, controlStyles.floating]}>
          <View style={[recordingStyles.dot, paused && recordingStyles.dotPaused]} />
          <CrossFade id={status} overlap={false} style={controlStyles.shrink}>
            <ThemedText accessibilityRole="header" type="headline" numberOfLines={1} maxFontSizeMultiplier={1.4}>{status}</ThemedText>
          </CrossFade>
        </Animated.View>
      </View>
      <Animated.View
        layout={layout}
        onLayout={({ nativeEvent }) => setPanelHeight(nativeEvent.layout.height)}
        style={[recordingStyles.panel, controlStyles.floating, { bottom: panelBottom, maxHeight: height - barTop - size.minTouch - panelBottom - spacing.lg }]}>
        <ScrollView alwaysBounceVertical={false} contentContainerStyle={recordingStyles.panelContent}>
          <Controls
            recording={recording}
            elapsed={elapsedMs(recording, now)}
            meters={track?.meters ?? 0}
            signal={signal === 'good' && track?.tooFast ? tooFastText : signalText[signal]}
          />
        </ScrollView>
      </Animated.View>
    </View>
  );
}

function Controls({ recording, elapsed, meters, signal }: { recording: Recording; elapsed: number; meters: number; signal: string }) {
  const router = useRouter();
  const { busy, problem, run } = useAction();
  const paused = recording.status === 'paused';
  const pace = paceOf(elapsed, meters);

  const finish = async () => {
    let closing = false;
    await run(async () => {
      const finished = await finishRecording();
      if (!finished) return;
      haptics.tap();
      router.replace({ pathname: '/activities/[id]', params: { id: finished.id, finished: '1' } });
      closing = true;
    });
    return closing;
  };

  const confirmFinish = () => Alert.alert(
    `Kết thúc ${activityName[recording.kind]}?`,
    'Bạn không thể ghi tiếp sau khi kết thúc.',
    [
      { text: 'Ghi tiếp', style: 'cancel' },
      { text: 'Kết thúc', style: 'destructive', onPress: () => void finish() },
    ],
  );

  return (
    <>
      <View>
        <Stat large label="Thời gian" value={formatDuration(elapsed)} spoken={spokenDuration(elapsed)} />
        <View style={screenStyles.divider} />
        <View style={recordingStyles.stats}>
          <Stat label="Quãng đường" value={formatDistance(meters)} />
          <Stat label="Nhịp độ" value={pace === null ? null : formatPace(pace)} spoken={pace === null ? undefined : spokenPace(pace)} />
        </View>
      </View>
      {!paused && <ThemedText accessibilityLiveRegion="polite" type="small" style={textStyles.secondary}>{signal}</ThemedText>}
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
          <Button
            variant="secondary"
            fadeLabel
            disabled={busy}
            label={paused ? 'Ghi tiếp' : 'Tạm dừng'}
            onPress={() => void run(() => withTap(paused ? resumeRecording : pauseRecording))}
          />
        </View>
        <View style={recordingStyles.action}>
          <HoldButton
            disabled={busy}
            label="Giữ để kết thúc"
            accessibilityLabel="Kết thúc"
            holdingLabel="Giữ tiếp…"
            hint="Hỏi lại trước khi kết thúc"
            onAssistivePress={confirmFinish}
            onHold={finish}
          />
        </View>
      </View>
    </>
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
