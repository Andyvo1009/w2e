import { ActivityIndicator, View } from 'react-native';

import { screenStyles } from '@/styles/screens';
import { palette } from '@/styles/tokens';

export function Loading({ label }: { label: string }) {
  return (
    <View style={screenStyles.loading}>
      <ActivityIndicator accessibilityLabel={label} color={palette.accent} />
    </View>
  );
}
