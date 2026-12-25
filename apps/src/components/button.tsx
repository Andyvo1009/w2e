import type { ReactNode } from 'react';
import { ActivityIndicator, Pressable } from 'react-native';

import { controlStyles, textStyles } from '@/styles/components';
import { palette } from '@/styles/tokens';

import { CrossFade } from './motion';
import { ThemedText } from './themed-text';

type Props = {
  label: string;
  onPress?: () => void;
  // `plain` and `destructive` have no background.
  variant?: 'primary' | 'secondary' | 'outline' | 'plain' | 'destructive';
  busy?: boolean;
  disabled?: boolean;
  hint?: string;
  icon?: ReactNode;
  // Fades to a new label, for a button that switches between two actions.
  fadeLabel?: boolean;
};

const backgrounds = {
  primary: controlStyles.primary,
  secondary: controlStyles.secondary,
  outline: controlStyles.outline,
  plain: controlStyles.plain,
  destructive: controlStyles.plain,
};

export function Button({ label, onPress, variant = 'primary', busy = false, disabled = false, hint, icon, fadeLabel = false }: Props) {
  const off = disabled || busy;
  const hasBackground = variant !== 'plain' && variant !== 'destructive';
  const color = off
    ? textStyles.secondary
    : variant === 'primary' ? textStyles.onDark : variant === 'destructive' ? textStyles.error : undefined;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={hint}
      accessibilityState={{ busy, disabled: off }}
      disabled={off}
      onPress={onPress}
      style={({ pressed }) => [
        controlStyles.button,
        backgrounds[variant],
        off && hasBackground && controlStyles.disabled,
        pressed && controlStyles.pressed,
      ]}>
      {icon}
      <CrossFade id={fadeLabel ? label : 'label'} overlap={false} style={controlStyles.shrink}>
        <ThemedText type="headline" style={[controlStyles.buttonText, color]}>{label}</ThemedText>
      </CrossFade>
      {busy && <ActivityIndicator color={palette.secondary} />}
    </Pressable>
  );
}

// A short action written as a link.
export function TextAction({ label, onPress, disabled }: { label: string; onPress: () => void; disabled?: boolean }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [controlStyles.textAction, (pressed || disabled) && controlStyles.pressed]}>
      <ThemedText style={textStyles.accent}>{label}</ThemedText>
    </Pressable>
  );
}
