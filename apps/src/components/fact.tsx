import { View } from 'react-native';

import { factStyles, textStyles } from '@/styles/components';

import { ThemedText } from './themed-text';

type Props = { label: string; value: string; compact?: boolean };

export function Fact({ label, value, compact = false }: Props) {
  return (
    <View accessible style={[factStyles.fact, compact && factStyles.compact]}>
      <ThemedText style={textStyles.secondary}>{label}</ThemedText>
      <ThemedText type="headline">{value}</ThemedText>
    </View>
  );
}
