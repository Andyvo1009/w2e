import { useEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, type ScrollViewInstance, View } from 'react-native';
import Animated, { Easing, ReduceMotion, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';

import { controlStyles, segmentStyles } from '@/styles/components';
import { duration, spacing } from '@/styles/tokens';

import { haptics } from './haptics';
import { CrossFade } from './motion';
import { ThemedText } from './themed-text';
import { useReducedMotion } from './use-reduced-motion';

type Place = { left: number; width: number };

const timing = { duration: duration.move, easing: Easing.out(Easing.cubic), reduceMotion: ReduceMotion.Never };

type Props<T> = {
  options: readonly { value: T; label: string }[];
  selected: T;
  onSelect: (value: T) => void;
  // For more options than fit on the screen.
  scrolls?: boolean;
};

export function Segmented<T extends string | null>({ options, selected, onSelect, scrolls = false }: Props<T>) {
  const list = useRef<ScrollViewInstance>(null);
  const [places, setPlaces] = useState<Record<string, Place>>({});
  const reducedMotion = useReducedMotion();
  const id = selected ?? 'none';
  const place = places[id];
  const left = place?.left;

  // Shows the selected option with a part of the one before it.
  useEffect(() => {
    if (left !== undefined) list.current?.scrollTo({ x: Math.max(0, left - 4 * spacing.md), animated: !reducedMotion });
  }, [left, reducedMotion]);

  const track = (
    <View accessibilityRole="radiogroup" style={segmentStyles.track}>
      {place && (reducedMotion
        ? <CrossFade id={id} style={[segmentStyles.highlight, place]} />
        : <Highlight {...place} />)}
      {options.map(({ value, label }) => (
        <Pressable
          key={value ?? 'none'}
          accessibilityRole="radio"
          accessibilityLabel={label}
          accessibilityState={{ checked: value === selected }}
          onLayout={({ nativeEvent: { layout: { x, width } } }) => setPlaces((all) => ({ ...all, [value ?? 'none']: { left: x, width } }))}
          onPress={() => {
            if (value !== selected) haptics.selection();
            onSelect(value);
          }}
          style={({ pressed }) => [segmentStyles.option, pressed && controlStyles.pressed]}>
          <ThemedText type={value === selected ? 'smallBold' : 'small'} numberOfLines={1} maxFontSizeMultiplier={1.4}>{label}</ThemedText>
        </Pressable>
      ))}
    </View>
  );

  if (!scrolls) return track;
  return (
    <ScrollView ref={list} horizontal showsHorizontalScrollIndicator={false} style={segmentStyles.scroll} contentContainerStyle={segmentStyles.scrollContent}>
      {track}
    </ScrollView>
  );
}

// The white pill behind the selected option. It slides to the next one.
function Highlight({ left, width }: Place) {
  const x = useSharedValue(left);
  const size = useSharedValue(width);

  useEffect(() => {
    x.set(withTiming(left, timing));
    size.set(withTiming(width, timing));
  }, [left, size, width, x]);

  return <Animated.View style={[segmentStyles.highlight, useAnimatedStyle(() => ({ left: x.get(), width: size.get() }))]} />;
}
