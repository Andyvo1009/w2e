import { View } from 'react-native';

import { textStyles } from '@/styles/components';
import { screenStyles } from '@/styles/screens';

import { ThemedText } from './themed-text';

export function Heading({ title, subtitle }: { title: string; subtitle?: string }) {
  return (
    <View style={screenStyles.tight}>
      <ThemedText accessibilityRole="header" type="title">{title}</ThemedText>
      {subtitle !== undefined && <ThemedText style={textStyles.secondary}>{subtitle}</ThemedText>}
    </View>
  );
}
