import { type ReactNode, useState } from 'react';
import { ScrollView, View } from 'react-native';
import Animated from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { BackButton } from '@/components/back-button';
import { CrossFade, glide } from '@/components/motion';
import { ThemedText } from '@/components/themed-text';
import { useReducedMotion } from '@/components/use-reduced-motion';
import { recordingStyles } from '@/styles/recording';
import { screenStyles } from '@/styles/screens';
import { size, spacing } from '@/styles/tokens';

import { LiveMap, type LiveMapProps } from './live-map';

type MapScreenProps = Pick<LiveMapProps, 'lines' | 'place' | 'live'> & {
  title: string;
  signal?: ReactNode;
  // Fades the panel to its new content when this changes.
  panel: string;
  // Shown in the panel at the bottom.
  children: ReactNode;
};

// Fills the screen with the map and keeps the controls on top of it.
export function MapScreen({ title, signal, panel, children, ...map }: MapScreenProps) {
  const { top, bottom } = useSafeAreaInsets();
  const [panelHeight, setPanelHeight] = useState(0);
  const layout = useReducedMotion() ? undefined : glide;
  const above = top + spacing.sm;
  const below = Math.max(bottom, spacing.lg);

  return (
    <View style={screenStyles.screen}>
      <LiveMap {...map} covered={{ top: above + size.minTouch, bottom: below + panelHeight }} />
      <View pointerEvents="box-none" style={[recordingStyles.overlay, { paddingTop: above, paddingBottom: below }]}>
        <View pointerEvents="box-none" style={recordingStyles.topBar}>
          <BackButton style={recordingStyles.floating} />
          <Animated.View layout={layout} style={[recordingStyles.floating, recordingStyles.titlePill]}>
            <CrossFade id={title} overlap={false}>
              <ThemedText type="emphasis" accessibilityRole="header" numberOfLines={1} adjustsFontSizeToFit maxFontSizeMultiplier={1.3}>{title}</ThemedText>
            </CrossFade>
          </Animated.View>
          {/* Keeps its place without a signal, so the title stays in the middle. */}
          <CrossFade id={signal === undefined ? 'none' : 'signal'} style={[recordingStyles.signal, signal !== undefined && recordingStyles.floating]}>
            {signal}
          </CrossFade>
        </View>
        <Animated.View
          layout={layout}
          onLayout={({ nativeEvent }) => setPanelHeight(nativeEvent.layout.height)}
          style={[recordingStyles.floating, recordingStyles.panel]}>
          <ScrollView bounces={false} style={recordingStyles.panelScroll}>
            <CrossFade id={panel} style={recordingStyles.panelContent}>{children}</CrossFade>
          </ScrollView>
        </Animated.View>
      </View>
    </View>
  );
}
