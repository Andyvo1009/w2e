import { HStack, Image, Spacer, Text, UnevenRoundedRectangle, VStack } from '@expo/ui/swift-ui';
import {
  accessibilityElement, accessibilityHidden, accessibilityLabel, activityBackgroundTint, background, dynamicTypeSize, font, foregroundStyle,
  frame, lineLimit, minimumScaleFactor, monospacedDigit, multilineTextAlignment, offset, opacity, padding,
} from '@expo/ui/swift-ui/modifiers';
import { createLiveActivity, type LiveActivityEnvironment, type LiveActivityLayout } from 'expo-widgets';

import type { LockScreenContent } from './lock-screen-view';

export type LiveActivityProps = Omit<LockScreenContent, 'recordingID' | 'weakAt'> & {
  colors: { background: string; text: string; accent: string };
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

  // Without a color, the system picks one that fits a light or a dark background.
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

  // Canva page 10.
  const bannerText = [lineLimit(1), minimumScaleFactor(0.6)];
  const bannerClock = [font({ textStyle: 'title2', weight: 'bold' }), monospacedDigit(), multilineTextAlignment('trailing'), ...bannerText];
  // One shoe print for each tenth of the next kilometer, left and right in turn.
  const print = (index: number) => (
    <HStack
      key={index}
      spacing={2}
      modifiers={[
        foregroundStyle(index < props.next.tenths ? props.colors.accent : props.colors.text),
        opacity(index < props.next.tenths ? 1 : 0.3),
        offset({ y: index % 2 === 0 ? 4.5 : -4.5 }),
        frame({ maxWidth: Infinity, alignment: 'leading' }),
      ]}>
      <UnevenRoundedRectangle topLeadingRadius={5} bottomLeadingRadius={5} topTrailingRadius={1} bottomTrailingRadius={1} modifiers={[frame({ width: 6, height: 10 })]} />
      <UnevenRoundedRectangle topLeadingRadius={2} bottomLeadingRadius={2} topTrailingRadius={5} bottomTrailingRadius={5} modifiers={[frame({ width: 14, height: 10 })]} />
    </HStack>
  );

  return {
    banner: (
      <VStack
        alignment="leading"
        spacing={4}
        modifiers={[
          padding({ horizontal: 18, vertical: 16 }),
          foregroundStyle(props.colors.text),
          // The system cuts off a card that is higher than 160 points.
          dynamicTypeSize({ max: 'xxLarge' }),
          // The system darkens the tint, so the card also paints the color itself.
          background(props.colors.background),
          activityBackgroundTint(props.colors.background),
        ]}>
        <HStack spacing={8}>
          <Image systemName={symbol} color={props.colors.accent} modifiers={[font({ textStyle: 'subheadline', weight: 'bold' })]} />
          <Text modifiers={[font({ textStyle: 'subheadline', weight: 'bold' }), ...bannerText]}>{props.title}</Text>
          <Spacer />
          {weak ? <Text modifiers={[font({ textStyle: 'footnote' }), opacity(0.7), lineLimit(1)]}>{props.weakSignal}</Text> : null}
        </HStack>
        <HStack spacing={12}>
          <Text modifiers={[font({ size: 44, weight: 'bold' }), monospacedDigit(), ...bannerText, frame({ maxWidth: Infinity, alignment: 'leading' })]}>{props.distance}</Text>
          <VStack alignment="trailing" spacing={0} modifiers={[frame({ width: 100, alignment: 'trailing' })]}>
            {props.timerStart === null
              ? <Text modifiers={[...bannerClock, accessibilityLabel(props.spokenElapsed)]}>{props.elapsed}</Text>
              : <Text date={new Date(props.timerStart)} dateStyle="timer" modifiers={bannerClock} />}
            <Text modifiers={[font({ textStyle: 'footnote' }), monospacedDigit(), opacity(0.7), ...bannerText, accessibilityLabel(props.spokenPace)]}>{props.pace ?? '–'}</Text>
          </VStack>
        </HStack>
        <HStack spacing={8} modifiers={[accessibilityHidden()]}>
          <HStack spacing={0} modifiers={[padding({ vertical: 4.5 })]}>{[0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map(print)}</HStack>
          <Text modifiers={[font({ textStyle: 'footnote', weight: 'bold' }), lineLimit(1)]}>{props.next.label}</Text>
        </HStack>
      </VStack>
    ),
    // For Apple Watch and CarPlay.
    bannerSmall: (
      <HStack spacing={8} modifiers={[padding({ all: 8 })]}>
        {icon()}
        {column(weak ? props.weakSignal : props.distance, clock)}
      </HStack>
    ),
    compactLeading: icon(props.colors.accent),
    compactTrailing: <Text modifiers={[font({ textStyle: 'subheadline', weight: 'semibold' }), monospacedDigit()]}>{props.distance}</Text>,
    minimal: icon(props.colors.accent),
    expandedLeading: icon(props.colors.accent),
    expandedCenter: title,
    expandedTrailing: signal,
    expandedBottom: numbers,
  };
}

export const recordingActivity = createLiveActivity<LiveActivityProps>('Recording', RecordingActivity);
