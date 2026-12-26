import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { Alert, ScrollView, useWindowDimensions, View } from 'react-native';
import Animated, { LayoutAnimationConfig } from 'react-native-reanimated';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

import { BackButton } from '@/components/back-button';
import { haptics } from '@/components/haptics';
import { HoldButton } from '@/components/hold-button';
import { Loading } from '@/components/loading';
import { Message } from '@/components/message';
import { fadeIn, fadeOut, openUp } from '@/components/motion';
import { RoundButton } from '@/components/round-button';
import { ThemedText } from '@/components/themed-text';
import { useReducedMotion } from '@/components/use-reduced-motion';
import { controlStyles, textStyles } from '@/styles/components';
import { recordingStyles } from '@/styles/recording';
import { screenStyles } from '@/styles/screens';
import { size, spacing } from '@/styles/tokens';

import { ProblemMessage, useAction, withTap } from './controls';
import { linesToLatest } from './distance';
import { activityStatus, formatDistance, formatDuration, formatKilometers, paceOf, spokenDuration, spokenPace } from './format';
import { GpsSignal } from './gps-signal';
import { LiveMap } from './live-map';
import { MapNote } from './map-note';
import { finishRecording, pauseRecording, resumeRecording } from './recorder';
import { signalOf, tooFastText } from './signal';
import { StartControls } from './start-controls';
import { Stat } from './stat';
import { elapsedMs, type Position, type Recording } from './types';
import { useActiveRecording } from './use-active-recording';
import { useTrack } from './use-track';
import { useWarmUp } from './use-warm-up';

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
function Ready({ recording, searching, position }: { recording: Recording | null; searching: boolean | null; position: Position | null }) {
  const { top, bottom } = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const { state } = useTrack(recording);
  const [controlsHeight, setControlsHeight] = useState(0);
  const track = recording && state.status === 'ready' ? state.track : null;
  const paused = recording?.status === 'paused';
  const live = recording ? !paused : searching === true;
  const now = useNow(live);
  const signal = signalOf(track?.last ?? position, now);
  const controlsBottom = Math.max(bottom, spacing.md);
  const barTop = top + spacing.sm;
  const maxHeight = height - barTop - size.minTouch - controlsBottom - spacing.lg;
  const reducedMotion = useReducedMotion();
  const title = recording ? activityStatus(recording.status) : 'Sẵn sàng ghi buổi tập';

  return (
    <View style={recordingStyles.liveScreen}>
      <LiveMap
        lines={track ? linesToLatest(track) : []}
        place={(track?.tooFast ? null : track?.latest) ?? track?.last ?? position}
        live={live}
        // Nothing lies beside the start button, so the map keeps its full height until the recording starts.
        covered={{ top: barTop + size.minTouch, bottom: recording ? controlsHeight + controlsBottom : controlsBottom }}
      />
      <View pointerEvents="box-none" style={[recordingStyles.top, { top: barTop }]}>
        <BackButton floating />
        {paused ? (
          <Animated.View entering={fadeIn} style={[recordingStyles.status, controlStyles.floating]}>
            <ThemedText accessibilityRole="header" type="headline" numberOfLines={1} maxFontSizeMultiplier={1.4}>{title}</ThemedText>
          </Animated.View>
        ) : (
          <>
            {/* The controls already show what is going on, so only screen readers get a title. */}
            <View accessible accessibilityRole="header" accessibilityLabel={title} pointerEvents="none" style={recordingStyles.title} />
            <GpsSignal signal={recording === null && searching === false ? 'off' : signal} />
          </>
        )}
      </View>
      <LayoutAnimationConfig skipEntering>
        {recording ? (
          <Animated.View
            key="recording"
            entering={reducedMotion ? fadeIn : openUp}
            onLayout={({ nativeEvent }) => setControlsHeight(nativeEvent.layout.height)}
            pointerEvents="box-none"
            style={[recordingStyles.controls, { bottom: controlsBottom, maxHeight }]}>
            <Controls
              key={recording.id}
              recording={recording}
              elapsed={elapsedMs(recording, now)}
              meters={track?.meters ?? 0}
              tooFast={signal === 'good' && track?.tooFast === true}
            />
          </Animated.View>
        ) : (
          <Animated.View key="start" exiting={fadeOut} pointerEvents="box-none" style={[recordingStyles.controls, { bottom: controlsBottom, maxHeight }]}>
            <StartControls located={searching !== false} />
          </Animated.View>
        )}
      </LayoutAnimationConfig>
    </View>
  );
}

function Controls({ recording, elapsed, meters, tooFast }: { recording: Recording; elapsed: number; meters: number; tooFast: boolean }) {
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
      {problem ? (
        <MapNote><ProblemMessage problem={problem} /></MapNote>
      ) : paused && recording.interrupted ? (
        <MapNote>
          <ThemedText type="smallBold" accessibilityRole="alert">Bản ghi đã bị gián đoạn</ThemedText>
          <ThemedText type="small" style={textStyles.secondary}>
            Ứng dụng đã bị đóng hoặc quyền vị trí đã bị tắt. Phần bị gián đoạn không được tính. Bạn có thể ghi tiếp hoặc kết thúc.
          </ThemedText>
        </MapNote>
      ) : !paused && tooFast && (
        <MapNote><ThemedText accessibilityLiveRegion="polite" type="small">{tooFastText}</ThemedText></MapNote>
      )}
      <View style={[recordingStyles.strip, controlStyles.floating]}>
        <Stat label="Thời gian" unit="Thời gian" value={formatDuration(elapsed)} spoken={spokenDuration(elapsed)} />
        <Stat label="Quãng đường" unit="km" value={formatKilometers(meters)} spoken={formatDistance(meters)} />
        <Stat label="Nhịp độ" unit="/km" value={pace === null ? null : formatDuration(pace)} spoken={pace === null ? undefined : spokenPace(pace)} />
      </View>
      <View style={recordingStyles.actions}>
        <RoundButton
          records={paused}
          disabled={busy}
          icon={paused
            ? { ios: 'play.fill', android: 'play_arrow', web: 'play_arrow' }
            : { ios: 'pause.fill', android: 'pause', web: 'pause' }}
          label={paused ? 'Ghi tiếp' : 'Tạm dừng'}
          onPress={() => void run(() => withTap(paused ? resumeRecording : pauseRecording))}
        />
        <HoldButton
          disabled={busy}
          icon={{ ios: 'stop.fill', android: 'stop', web: 'stop' }}
          label="Giữ để kết thúc"
          accessibilityLabel="Kết thúc"
          holdingLabel="Giữ tiếp…"
          hint="Hỏi lại trước khi kết thúc"
          onAssistivePress={confirmFinish}
          onHold={finish}
        />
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
