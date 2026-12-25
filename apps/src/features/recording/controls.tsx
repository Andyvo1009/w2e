import { useState } from 'react';
import { Linking, Pressable, View } from 'react-native';

import { CrossFade } from '@/components/motion';
import { ThemedText } from '@/components/themed-text';
import { controlStyles, textStyles } from '@/styles/components';

import type { StartResult } from './types';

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

// Runs one action at a time and keeps the reason when it does not succeed.
export function useAction() {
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

export function Heading({ title }: { title: string }) {
  return <ThemedText type="title" accessibilityRole="header">{title}</ThemedText>;
}

export function ProblemMessage({ problem }: { problem: Problem }) {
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

type ActionProps = {
  label: string;
  onPress: () => void;
  primary?: boolean;
  busy?: boolean;
  // Fades to a new label, for a button that switches between two actions.
  fadeLabel?: boolean;
};

export function Action({ label, onPress, primary = false, busy = false, fadeLabel = false }: ActionProps) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ busy, disabled: busy }}
      disabled={busy}
      onPress={onPress}
      style={({ pressed }) => [
        controlStyles.button,
        primary ? controlStyles.primary : controlStyles.secondary,
        busy && controlStyles.disabled,
        pressed && controlStyles.pressed,
      ]}>
      <CrossFade id={fadeLabel ? label : 'label'} overlap={false}>
        <ThemedText type="smallBold" style={controlStyles.buttonText}>{label}</ThemedText>
      </CrossFade>
    </Pressable>
  );
}
