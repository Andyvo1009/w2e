import { View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { textStyles } from '@/styles/components';
import { recordingStyles } from '@/styles/recording';
import { screenStyles } from '@/styles/screens';

type Props = {
  label: string;
  // Null when it is not known.
  value: string | null;
  spoken?: string;
  // Takes the place of the visible label where there is little room. Screen readers still hear the label.
  unit?: string;
  // The main number of the screen.
  large?: boolean;
};

export function Stat({ label, value, spoken, unit, large = false }: Props) {
  return (
    <View accessible accessibilityLabel={`${label}: ${value === null ? 'chưa có' : spoken ?? value}`} style={[!large && screenStyles.flex, unit !== undefined && recordingStyles.short]}>
      <ThemedText type={large ? 'display' : 'value'} numberOfLines={1} adjustsFontSizeToFit maxFontSizeMultiplier={1.3} style={textStyles.tabular}>
        {value ?? '–'}
      </ThemedText>
      {/* Stays smaller than the number above it. */}
      <ThemedText type="small" maxFontSizeMultiplier={unit === undefined ? undefined : 1.4} style={textStyles.secondary}>{unit ?? label}</ThemedText>
    </View>
  );
}
