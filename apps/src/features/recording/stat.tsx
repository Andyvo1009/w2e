import { View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { textStyles } from '@/styles/components';
import { screenStyles } from '@/styles/screens';

type Props = {
  label: string;
  // Null when it is not known.
  value: string | null;
  spoken?: string;
  // The main number of the screen.
  large?: boolean;
};

export function Stat({ label, value, spoken, large = false }: Props) {
  return (
    <View accessible accessibilityLabel={`${label}: ${value === null ? 'chưa có' : spoken ?? value}`} style={!large && screenStyles.flex}>
      <ThemedText type={large ? 'display' : 'value'} numberOfLines={1} adjustsFontSizeToFit maxFontSizeMultiplier={1.3} style={textStyles.tabular}>
        {value ?? '–'}
      </ThemedText>
      <ThemedText type="small" style={textStyles.secondary}>{label}</ThemedText>
    </View>
  );
}
