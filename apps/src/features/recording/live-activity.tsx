import { HStack, Image, Spacer, Text, VStack } from '@expo/ui/swift-ui';
import { accessibilityElement, accessibilityLabel, font, foregroundStyle, frame, lineLimit, minimumScaleFactor, monospacedDigit, padding } from '@expo/ui/swift-ui/modifiers';
import { createLiveActivity, type LiveActivityEnvironment, type LiveActivityLayout } from 'expo-widgets';

import type { LockScreenContent } from './lock-screen-view';

export type LiveActivityProps = Omit<LockScreenContent, 'recordingID' | 'weakAt'> & {
  // For the Dynamic Island, which is always black.
  accent: string;
};

// Runs in the widget extension, not in the app: it can only use its arguments and Expo UI, so its
// styles are here instead of in src/styles.
function RecordingActivity(props: LiveActivityProps, { isStale }: LiveActivityEnvironment): LiveActivityLayout {
  'widget';
  const paused = props.state === 'paused';
  const weak = !paused && (props.state === 'weak' || isStale === true);
  const symbol = paused ? 'pause.fill' : weak ? 'location.slash.fill' : props.kind === 'run' ? 'figure.run' : 'figure.walk';
  const secondary = foregroundStyle({ type: 'hierarchical', style: 'secondary' });
  const value = [font({ textStyle: 'title2', weight: 'semibold' }), monospacedDigit(), lineLimit(1), minimumScaleFactor(0.6)];

  // Without a color, the system picks one that fits a light or a dark lock screen.
  const icon = (color?: string) => (
    <Image systemName={symbol} color={color} modifiers={[font({ textStyle: 'headline' })]} />
  );
  const title = <Text modifiers={[font({ textStyle: 'headline' }), lineLimit(1), minimumScaleFactor(0.7)]}>{props.title}</Text>;
  const signal = weak ? <Text modifiers={[font({ textStyle: 'subheadline' }), secondary, lineLimit(1)]}>{props.weakSignal}</Text> : null;
  // The system runs this clock. The text would be as wide as it can be, so its column limits it.
  const clock = props.timerStart === null
    ? <Text modifiers={[...value, accessibilityLabel(props.spokenElapsed)]}>{props.elapsed}</Text>
    : <Text date={new Date(props.timerStart)} dateStyle="timer" modifiers={value} />;
  const column = (label: string, content: React.ReactNode) => (
    <VStack alignment="leading" spacing={2} modifiers={[frame({ maxWidth: Infinity, alignment: 'leading' }), accessibilityElement('combine')]}>
      {content}
      <Text modifiers={[font({ textStyle: 'caption' }), secondary, lineLimit(1)]}>{label}</Text>
    </VStack>
  );
  const numbers = (
    <HStack spacing={12}>
      {column('Thời gian', clock)}
      {column('Quãng đường', <Text modifiers={value}>{props.distance}</Text>)}
      {column('Nhịp độ', <Text modifiers={[...value, accessibilityLabel(props.spokenPace)]}>{props.pace ?? '–'}</Text>)}
    </HStack>
  );

  return {
    banner: (
      <VStack alignment="leading" spacing={12} modifiers={[padding({ all: 16 })]}>
        <HStack spacing={8}>
          {icon()}
          {title}
          <Spacer />
          {signal}
        </HStack>
        {numbers}
      </VStack>
    ),
    // For Apple Watch and CarPlay.
    bannerSmall: (
      <HStack spacing={8} modifiers={[padding({ all: 8 })]}>
        {icon()}
        {column(weak ? props.weakSignal : props.distance, clock)}
      </HStack>
    ),
    compactLeading: icon(props.accent),
    compactTrailing: <Text modifiers={[font({ textStyle: 'subheadline', weight: 'semibold' }), monospacedDigit()]}>{props.distance}</Text>,
    minimal: icon(props.accent),
    expandedLeading: icon(props.accent),
    expandedCenter: title,
    expandedTrailing: signal,
    expandedBottom: numbers,
  };
}

export const recordingActivity = createLiveActivity<LiveActivityProps>('Recording', RecordingActivity);
