import type { ReactNode } from 'react';
import { Pressable, ScrollView, type StyleProp, View, type ViewStyle } from 'react-native';

import { haptics } from '@/components/haptics';
import { ThemedText } from '@/components/themed-text';
import { controlStyles } from '@/styles/components';
import { shareStyles } from '@/styles/recording';
import { screenStyles } from '@/styles/screens';

type Props<T> = {
  title: string;
  options: readonly { value: T; label: string; style: StyleProp<ViewStyle>; icon?: ReactNode }[];
  selected: T;
  disabled: boolean;
  onSelect: (value: T) => void;
};

// A row of round samples to choose one from.
export function Swatches<T extends string>({ title, options, selected, disabled, onSelect }: Props<T>) {
  return (
    <View style={screenStyles.tight}>
      <ThemedText type="headline">{title}</ThemedText>
      <ScrollView
        horizontal
        accessibilityRole="radiogroup"
        accessibilityLabel={title}
        showsHorizontalScrollIndicator={false}
        style={shareStyles.swatchList}
        contentContainerStyle={shareStyles.swatchContent}>
        {options.map(({ value, label, style, icon }) => (
          <Pressable
            key={value}
            accessibilityRole="radio"
            accessibilityLabel={label}
            accessibilityState={{ checked: value === selected, disabled }}
            disabled={disabled}
            onPress={() => {
              if (value !== selected) haptics.selection();
              onSelect(value);
            }}
            style={({ pressed }) => [shareStyles.option, pressed && controlStyles.pressed]}>
            <View style={[shareStyles.ring, value === selected && shareStyles.ringChosen]}>
              <View style={[shareStyles.swatch, style]}>{icon}</View>
            </View>
            <ThemedText type="caption" maxFontSizeMultiplier={1.6}>{label}</ThemedText>
          </Pressable>
        ))}
      </ScrollView>
    </View>
  );
}
