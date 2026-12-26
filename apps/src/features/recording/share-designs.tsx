import { type ReactNode, useEffect, useRef, useState } from 'react';
import { ScrollView, type ScrollViewInstance, useWindowDimensions, View } from 'react-native';

import { useReducedMotion } from '@/components/use-reduced-motion';
import { shareCard, shareStyles } from '@/styles/recording';
import { size, spacing } from '@/styles/tokens';

import type { Design } from './share-options';

type Props = {
  options: readonly { value: Design; label: string }[];
  selected: Design;
  onSelect: (design: Design) => void;
  // What the image shows, for screen readers.
  label: string;
  transparent: boolean;
  children: (design: Design) => ReactNode;
};

// Leaves room for the choices below, and for a part of the next design.
const widest = 0.78;
const highest = 0.46;

// The designs side by side. Swiping to one selects it.
export function ShareDesigns(props: Props) {
  const { width: windowWidth, height } = useWindowDimensions();
  const scale = Math.min(
    1,
    (Math.min(windowWidth, size.contentWidth) * widest) / shareCard.width,
    (height * highest) / shareCard.height,
  );

  // Starts again at the selected design when the places of the designs change.
  return <Row key={`${props.options.length}-${scale}`} scale={scale} {...props} />;
}

function Row({ options, selected, onSelect, label, transparent, children, scale }: Props & { scale: number }) {
  const list = useRef<ScrollViewInstance>(null);
  const reducedMotion = useReducedMotion();
  const [room, setRoom] = useState(0);
  const frame = { width: shareCard.width * scale, height: shareCard.height * scale };
  const step = frame.width + spacing.md;
  const index = options.findIndex(({ value }) => value === selected);
  const [start] = useState({ x: index * step, y: 0 });

  useEffect(() => {
    list.current?.scrollTo({ x: index * step, animated: !reducedMotion });
  }, [index, reducedMotion, step]);

  return (
    <ScrollView
      ref={list}
      horizontal
      showsHorizontalScrollIndicator={false}
      decelerationRate="fast"
      snapToInterval={step}
      disableIntervalMomentum
      contentOffset={start}
      onLayout={({ nativeEvent }) => setRoom(nativeEvent.layout.width)}
      onMomentumScrollEnd={({ nativeEvent }) => {
        const reached = options[Math.round(nativeEvent.contentOffset.x / step)];
        if (reached && reached.value !== selected) onSelect(reached.value);
      }}
      style={shareStyles.designs}
      contentContainerStyle={[shareStyles.designList, { paddingHorizontal: Math.max(0, (room - frame.width) / 2) }]}>
      {options.map(({ value }) => (
        <View
          key={value}
          accessible={value === selected}
          accessibilityRole="image"
          accessibilityLabel={label}
          accessibilityElementsHidden={value !== selected}
          importantForAccessibility={value === selected ? 'yes' : 'no-hide-descendants'}
          style={[shareStyles.preview, frame]}>
          {transparent && <View style={shareStyles.checkers} />}
          <View style={[shareStyles.scaled, { transform: [{ scale }] }]}>{children(value)}</View>
        </View>
      ))}
    </ScrollView>
  );
}
