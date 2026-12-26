import { SymbolView, type SymbolViewProps } from 'expo-symbols';
import { View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { controlStyles } from '@/styles/components';
import { recordingStyles } from '@/styles/recording';
import { palette, size } from '@/styles/tokens';

import { type Signal, signalName } from './signal';

const icons: Record<Signal | 'off', { name: SymbolViewProps['name']; color: string }> = {
  off: { name: { ios: 'location.slash.fill', android: 'location_off', web: 'location_off' }, color: palette.secondary },
  searching: { name: { ios: 'location', android: 'location_searching', web: 'location_searching' }, color: palette.secondary },
  weak: { name: { ios: 'location.fill', android: 'my_location', web: 'my_location' }, color: palette.orange },
  good: { name: { ios: 'location.fill', android: 'my_location', web: 'my_location' }, color: palette.accent },
};

// Only an icon while the signal is good. Anything else is also named, so no color has to be guessed.
export function GpsSignal({ signal }: { signal: Signal | 'off' }) {
  const { name, color } = icons[signal];
  const named = signal !== 'good';
  return (
    <View
      accessible
      accessibilityLabel={signalName[signal]}
      accessibilityLiveRegion="polite"
      style={[controlStyles.round, controlStyles.floating, named && recordingStyles.signal]}>
      <SymbolView name={name} tintColor={color} size={size.icon - 4} />
      {named && <ThemedText type="smallBold" numberOfLines={1} maxFontSizeMultiplier={1.4}>{signalName[signal]}</ThemedText>}
    </View>
  );
}
