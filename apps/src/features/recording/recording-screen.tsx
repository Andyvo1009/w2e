import { useRouter } from 'expo-router';
import { type ReactNode, useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Linking, Pressable, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { useAuth } from '@/features/auth/session-context';
import { controlStyles, textStyles } from '@/styles/components';
import { screenStyles } from '@/styles/screens';
import { palette } from '@/styles/tokens';

import { usableAccuracy } from './distance';
import { formatDistance, formatDuration, spokenDuration } from './format';
import { deleteRecording, finishRecording, pauseRecording, resumeRecording, startRecording } from './recorder';
import { recordingStyles } from './styles';
import { elapsedMs, type Recording, type RecordingKind, type StartResult } from './types';
import { useActiveRecording } from './use-active-recording';
import { type Track, useTrack } from './use-track';

const activityName: Record<RecordingKind, string> = { walk: 'buổi đi bộ', run: 'buổi chạy bộ' };
const signalLostAfter = 15_000;

type Problem = Exclude<StartResult, 'started'> | 'failed';

const problems: Record<Problem, { text: string; settings?: boolean }> = {
  unavailable: { text: 'Thiết bị hoặc phiên bản ứng dụng này chưa hỗ trợ ghi quãng đường.' },
  'services-off': { text: 'Dịch vụ định vị đang tắt. Hãy bật định vị trong Cài đặt của điện thoại rồi thử lại.' },
  denied: { text: 'Walk & Earn cần quyền vị trí để ghi quãng đường. Số bước và điểm hằng ngày của bạn không bị ảnh hưởng.' },
  blocked: {
    text: 'Quyền vị trí đang tắt. Hãy cho phép trong Cài đặt để ghi quãng đường. Số bước và điểm hằng ngày của bạn không bị ảnh hưởng.',
    settings: true,
  },
  approximate: { text: 'Vị trí chính xác đang tắt nên không thể ghi quãng đường. Hãy bật Vị trí chính xác trong Cài đặt.', settings: true },
  failed: { text: 'Chưa thể thực hiện. Hãy thử lại.' },
};

export function RecordingScreen() {
  const { state, reload } = useActiveRecording();
  const [finished, setFinished] = useState<Recording | null>(null);

  if (finished) return <Summary recording={finished} />;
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
    ? <Active key={state.recording.id} recording={state.recording} onFinish={setFinished} />
    : <Start />;
}

// Runs one action at a time and keeps the reason when it does not succeed.
function useAction() {
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<Problem | null>(null);

  async function run(action: () => Promise<StartResult | void>) {
    if (busy) return;
    setBusy(true);
    setProblem(null);
    try {
      const result = await action();
      if (result && result !== 'started') setProblem(result);
    } catch {
      setProblem('failed');
    } finally {
      setBusy(false);
    }
  }
  return { busy, problem, run };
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

function Active({ recording, onFinish }: { recording: Recording; onFinish: (recording: Recording) => void }) {
  const track = useTrack(recording.id);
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
        if (finished) onFinish(finished);
      }),
    },
  ]);

  return (
    <>
      <Heading title={paused ? 'Đang tạm dừng' : `Đang ghi ${name}`} />
      <Totals ms={elapsedMs(recording, now)} meters={track.meters}>
        <ThemedText type="small" accessibilityLiveRegion="polite" style={recordingStyles.onForestMuted}>
          {paused ? 'Định vị đang tắt.' : signalText(track, now)}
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

function signalText({ last }: Track, now: number) {
  if (last === null || now - last.recordedAt > signalLostAfter) return 'Đang tìm tín hiệu GPS…';
  if (last.accuracy === null || last.accuracy > usableAccuracy) return 'Tín hiệu GPS yếu. Quãng đường có thể thiếu.';
  return 'Tín hiệu GPS tốt.';
}

function Summary({ recording }: { recording: Recording }) {
  const router = useRouter();
  const track = useTrack(recording.id);
  const { busy, problem, run } = useAction();

  const remove = () => Alert.alert('Xóa bản ghi này?', 'Quãng đường sẽ bị xóa khỏi điện thoại và không thể khôi phục.', [
    { text: 'Giữ lại', style: 'cancel' },
    {
      text: 'Xóa',
      style: 'destructive',
      onPress: () => void run(async () => {
        await deleteRecording(recording.id);
        router.back();
      }),
    },
  ]);

  return (
    <>
      <Heading title={`Đã lưu ${activityName[recording.kind]}`} />
      <Totals ms={recording.recordedMs} meters={track.meters}>
        <ThemedText type="small" style={recordingStyles.onForestMuted}>
          {track.last === null ? 'Không có tín hiệu GPS nên chưa có quãng đường.' : 'Quãng đường là ước tính từ GPS.'}
        </ThemedText>
      </Totals>
      <ThemedText type="small" style={textStyles.secondary}>Bản ghi được lưu trên điện thoại này.</ThemedText>
      {problem && <ProblemMessage problem={problem} />}
      <Action primary busy={busy} label="Xong" onPress={() => router.back()} />
      <Action busy={busy} label="Xóa bản ghi" onPress={remove} />
    </>
  );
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

function Heading({ title }: { title: string }) {
  return <ThemedText type="title" accessibilityRole="header">{title}</ThemedText>;
}

function ProblemMessage({ problem }: { problem: Problem }) {
  const { text, settings } = problems[problem];
  return (
    <View>
      <ThemedText accessibilityRole="alert" type="small" style={textStyles.error}>{text}</ThemedText>
      {settings && (
        <Pressable accessibilityRole="button" onPress={() => void Linking.openSettings()} style={controlStyles.textAction}>
          <ThemedText type="smallBold">Mở Cài đặt</ThemedText>
        </Pressable>
      )}
    </View>
  );
}

type ActionProps = { label: string; onPress: () => void; primary?: boolean; busy?: boolean };

function Action({ label, onPress, primary = false, busy = false }: ActionProps) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ busy, disabled: busy }}
      disabled={busy}
      onPress={onPress}
      style={({ pressed }) => [
        controlStyles.button,
        primary ? controlStyles.primary : controlStyles.secondary,
        busy && controlStyles.disabled,
        pressed && controlStyles.pressed,
      ]}>
      <ThemedText type="smallBold" style={controlStyles.buttonText}>{label}</ThemedText>
    </Pressable>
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
