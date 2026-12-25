import { useRouter } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { Pressable } from 'react-native';

import { controlStyles } from '@/styles/components';
import { palette, size } from '@/styles/tokens';

type Props = {
  onPress?: () => void;
  disabled?: boolean;
  // On top of a map instead of the screen background.
  floating?: boolean;
};

export function BackButton({ onPress, disabled, floating = false }: Props) {
  const router = useRouter();

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="Quay lại"
      disabled={disabled}
      onPress={onPress ?? (() => router.canGoBack() ? router.back() : router.replace('/'))}
      style={({ pressed }) => [controlStyles.round, floating && controlStyles.floating, pressed && controlStyles.pressed]}>
      <SymbolView name={{ ios: 'chevron.left', android: 'chevron_left', web: 'chevron_left' }} tintColor={palette.ink} size={size.icon - 4} weight="semibold" />
    </Pressable>
  );
}
