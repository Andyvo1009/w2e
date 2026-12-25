import { SymbolView, type SymbolViewProps } from 'expo-symbols';
import { View } from 'react-native';

import { palette, size } from '@/styles/tokens';

import { usableAccuracy } from './distance';
import type { Position } from './types';

const lostAfter = 15_000;

type Signal = { label: string; icon: SymbolViewProps['name']; color: string };

const signals = {
  searching: {
    label: 'Đang tìm tín hiệu GPS',
    icon: { ios: 'location', android: 'location_searching', web: 'location_searching' },
    color: palette.secondaryText,
  },
  weak: {
    label: 'Tín hiệu GPS yếu, quãng đường có thể thiếu',
    icon: { ios: 'location.slash', android: 'location_disabled', web: 'location_disabled' },
    color: palette.error,
  },
  good: {
    label: 'Tín hiệu GPS tốt',
    icon: { ios: 'location.fill', android: 'my_location', web: 'my_location' },
    color: palette.forest,
  },
} satisfies Record<string, Signal>;

function signalOf(last: Position | null, now: number): Signal {
  if (last === null || now - last.recordedAt > lostAfter) return signals.searching;
  if (last.accuracy === null || last.accuracy > usableAccuracy) return signals.weak;
  return signals.good;
}

// Shows the GPS signal as an icon only. Screen readers get it in words.
export function SignalIcon({ last, now }: { last: Position | null; now: number }) {
  const { label, icon, color } = signalOf(last, now);
  return (
    <View accessible accessibilityRole="image" accessibilityLabel={label} accessibilityLiveRegion="polite">
      <SymbolView name={icon} tintColor={color} size={size.tabIcon} />
    </View>
  );
}
