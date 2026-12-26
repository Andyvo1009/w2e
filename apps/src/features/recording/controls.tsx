import { useState } from 'react';
import { Linking, View } from 'react-native';

import { TextAction } from '@/components/button';
import { haptics } from '@/components/haptics';
import { ThemedText } from '@/components/themed-text';
import { textStyles } from '@/styles/components';

import type { StartResult } from './types';

type Problem = Exclude<StartResult, 'started'> | 'failed';

const problems: Record<Problem, { text: string; settings?: boolean }> = {
  unavailable: { text: 'Thiết bị hoặc phiên bản ứng dụng này chưa hỗ trợ ghi quãng đường.' },
  'services-off': { text: 'Dịch vụ định vị đang tắt. Hãy bật định vị trong Cài đặt của điện thoại rồi thử lại.' },
  denied: { text: 'Dibo cần quyền vị trí để ghi quãng đường. Số bước và điểm hằng ngày của bạn không bị ảnh hưởng.' },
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
      if (result && result !== 'started') {
        setProblem(result);
        haptics.failed();
      }
    } catch {
      setProblem('failed');
      haptics.failed();
    } finally {
      setBusy(false);
    }
  }
  return { busy, problem, run };
}

// Lets the user feel that it worked without looking at the screen.
export async function withTap(action: () => Promise<StartResult | void>) {
  const result = await action();
  if (!result || result === 'started') haptics.tap();
  return result;
}

export function ProblemMessage({ problem }: { problem: Problem }) {
  const { text, settings } = problems[problem];
  return (
    <View>
      <ThemedText accessibilityRole="alert" type="small" style={textStyles.error}>{text}</ThemedText>
      {settings && <TextAction label="Mở Cài đặt" onPress={() => void Linking.openSettings()} />}
    </View>
  );
}
