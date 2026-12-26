import { SymbolView, type SymbolViewProps } from 'expo-symbols';
import { Pressable, View } from 'react-native';

import { controlStyles, roundStyles, textStyles } from '@/styles/components';
import { palette, size } from '@/styles/tokens';

import { CrossFade } from './motion';
import { ThemedText } from './themed-text';

type Props = {
  icon: SymbolViewProps['name'];
  label: string;
  onPress: () => void;
  // The yellow of the button that records.
  records?: boolean;
  disabled?: boolean;
};

// A round button on top of a map, with its name below it.
export function RoundButton({ icon, label, onPress, records = false, disabled = false }: Props) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [roundStyles.button, pressed && controlStyles.pressed]}>
      <View style={[controlStyles.floating, roundStyles.circle, records && roundStyles.records]}>
        <SymbolView name={icon} tintColor={palette.ink} size={size.recordIcon} />
      </View>
      <RoundLabel label={label} />
    </Pressable>
  );
}

export function RoundLabel({ label }: { label: string }) {
  return (
    <View style={[controlStyles.floating, roundStyles.label]}>
      <CrossFade id={label} overlap={false}>
        <ThemedText type="smallBold" maxFontSizeMultiplier={1.4} style={textStyles.center}>{label}</ThemedText>
      </CrossFade>
    </View>
  );
}
