import type { ReactNode } from 'react';
import { ScrollView } from 'react-native';
import Animated from 'react-native-reanimated';

import { fadeIn } from '@/components/motion';
import { controlStyles } from '@/styles/components';
import { recordingStyles } from '@/styles/recording';

// A message above the controls on the map. Scrolls when large text does not fit there.
export function MapNote({ children }: { children: ReactNode }) {
  return (
    <Animated.View entering={fadeIn} style={[recordingStyles.note, controlStyles.floating]}>
      <ScrollView alwaysBounceVertical={false} contentContainerStyle={recordingStyles.noteContent}>{children}</ScrollView>
    </Animated.View>
  );
}
