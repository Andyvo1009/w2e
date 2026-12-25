import { View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { textStyles } from '@/styles/components';
import { recordingStyles } from '@/styles/recording';
import { screenStyles } from '@/styles/screens';

import type { TrackPoint } from './types';

export type RouteMapProps = { lines: TrackPoint[][]; label: string };

// Google Maps on Android closes the app when it has no API key, so only iOS shows the map for now.
// iOS uses route-map.ios.tsx.
export function RouteMap({ label }: RouteMapProps) {
  return (
    <View style={[screenStyles.card, screenStyles.spaced, recordingStyles.noMap]} accessibilityLabel={label}>
      <ThemedText>Bản đồ chưa sẵn sàng trên thiết bị này</ThemedText>
      <ThemedText type="small" style={textStyles.secondary}>Quãng đường, thời gian và nhịp độ vẫn được tính đầy đủ.</ThemedText>
    </View>
  );
}
