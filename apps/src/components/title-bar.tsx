import { View } from 'react-native';

import { screenStyles } from '@/styles/screens';

import { BackButton } from './back-button';
import { ThemedText } from './themed-text';

// The back button with the screen's name next to it.
export function TitleBar({ title, onBack }: { title: string; onBack: () => void }) {
  return (
    <View style={screenStyles.titleBar}>
      <BackButton onPress={onBack} />
      <ThemedText accessibilityRole="header" type="section" style={screenStyles.flex}>{title}</ThemedText>
    </View>
  );
}
