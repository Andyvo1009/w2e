import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { Alert, ScrollView, useWindowDimensions, View } from 'react-native';
import Animated from 'react-native-reanimated';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

import { BackButton } from '@/components/back-button';
import { Button } from '@/components/button';
import { Fact } from '@/components/fact';
import { haptics } from '@/components/haptics';
import { HoldButton } from '@/components/hold-button';
import { Loading } from '@/components/loading';
import { Message } from '@/components/message';
import { CrossFade, glide } from '@/components/motion';
import { ThemedText } from '@/components/themed-text';
import { useReducedMotion } from '@/components/use-reduced-motion';
import { useAuth } from '@/features/auth/session-context';
import { controlStyles, textStyles } from '@/styles/components';
import { recordingStyles } from '@/styles/recording';
import { screenStyles } from '@/styles/screens';
import { size, spacing } from '@/styles/tokens';

import { ProblemMessage, useAction } from './controls';
import { linesToLatest } from './distance';
import { activityStatus, formatDistance, formatDuration, formatPace, paceOf, spokenDuration, spokenPace } from './format';
import { GpsSignal } from './gps-signal';
import { LiveMap } from './live-map';
import { finishRecording, pauseRecording, resumeRecording, startRecording } from './recorder';
import { signalOf, signalText, tooFastText } from './signal';
import { Stat } from './stat';
import { elapsedMs, type Position, type Recording, type StartResult } from './types';
import { useActiveRecording } from './use-active-recording';
import { useTrack } from './use-track';
import { useWarmUp } from './use-warm-up';

// Lets the user feel that it worked without looking at the screen.
async function withTap(action: () => Promise<StartResult | void>) {
  const result = await action();
  if (!result || result === 'started') haptics.tap();
  return result;
}

export function RecordingScreen() {
  const { state, reload } = useActiveRecording();
  const { searching, position } = useWarmUp(state.status === 'ready' && state.recording === null);

  if (state.status === 'ready') return <Ready recording={state.recording} searching={searching} position={position} />;
  return (
    <SafeAreaView style={screenStyles.screen}>
      <ScrollView contentContainerStyle={[screenStyles.content, screenStyles.fill]}>
        <BackButton />
        {state.status === 'loading' && <Loading label="Đang tải" />}
        {state.status === 'error' && (
          <Message alert title="Chưa thể mở bản ghi trên điện thoại này." action="Thử lại" onPress={reload} />
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

// One map before and during a recording, so it does not load again at the start.
function Ready({ recording, searching, position }: { recording: Recording | null; searching: boolean; position: Position | null }) {
  const { top, bottom } = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const { state } = useTrack(recording);
  const [panelHeight, setPanelHeight] = useState(0);
  const track = recording && state.status === 'ready' ? state.track : null;
  const paused = recording?.status === 'paused';
  const live = recording ? !paused : searching;
  const now = useNow(live);
  const signal = signalOf(track?.last ?? position, now);
  const panelBottom = Math.max(bottom, spacing.md);
  const barTop = top + spacing.sm;
  const layout = useReducedMotion() ? undefined : glide;

  return (
    <View style={recordingStyles.liveScreen}>
      <LiveMap
        lines={track ? linesToLatest(track) : []}
        place={(track?.tooFast ? null : track?.latest) ?? track?.last ?? position}
        live={live}
        covered={{ top: barTop + size.minTouch, bottom: panelHeight + panelBottom }}
      />
      <View pointerEvents="box-none" style={[recordingStyles.top, { top: barTop }]}>
        <BackButton floating />
        <Animated.View layout={layout} style={[recordingStyles.status, controlStyles.floating]}>
          {recording ? <Status recording={recording} /> : <GpsSignal signal={searching ? signal : 'off'} />}
        </Animated.View>
      </View>
      <Animated.View
        layout={layout}
        onLayout={({ nativeEvent }) => setPanelHeight(nativeEvent.layout.height)}
        style={[recordingStyles.panel, controlStyles.floating, { bottom: panelBottom, maxHeight: height - barTop - size.minTouch - panelBottom - spacing.lg }]}>
        <ScrollView alwaysBounceVertical={false} contentContainerStyle={recordingStyles.panelContent}>
          {recording ? (
            <Controls
              key={recording.id}
              recording={recording}
              elapsed={elapsedMs(recording, now)}
              meters={track?.meters ?? 0}
              signal={signal === 'good' && track?.tooFast ? tooFastText : signalText[signal]}
            />
          ) : <Start />}
        </ScrollView>
      </Animated.View>
    </View>
  );
}

function Start() {
  const { session } = useAuth();
  const { busy, problem, run } = useAction();

  return (
    <>
      <View style={screenStyles.tight}>
        <ThemedText accessibilityRole="header" type="section">Sẵn sàng ghi buổi tập</ThemedText>
        <ThemedText type="small" style={textStyles.secondary}>Vị trí chỉ được lưu trong lúc ghi.</ThemedText>
      </View>
      <Fact compact label="Điểm thưởng" value="Tính theo số bước" />
      {problem && <ProblemMessage problem={problem} />}
      <Button
        busy={busy}
        label={busy ? 'Đang bắt đầu…' : 'Bắt đầu'}
        onPress={() => void run(async () => session ? withTap(() => startRecording(session.user.id)) : undefined)}
      />
    </>
  );
}

function Status({ recording }: { recording: Recording }) {
  const status = activityStatus(recording.status);
  return (
    <>
      <View style={[recordingStyles.dot, recording.status === 'paused' && recordingStyles.dotPaused]} />
      <CrossFade id={status} overlap={false} style={controlStyles.shrink}>
        <ThemedText accessibilityRole="header" type="headline" numberOfLines={1} maxFontSizeMultiplier={1.4}>{status}</ThemedText>
      </CrossFade>
    </>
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
    'Kết thúc buổi tập?',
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
