import { useRouter } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { Pressable } from 'react-native';

import { controlStyles } from '@/styles/components';
import { palette, size } from '@/styles/tokens';

export function BackButton() {
  const router = useRouter();

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="Quay lại"
      onPress={() => router.canGoBack() ? router.back() : router.replace('/')}
      style={({ pressed }) => [controlStyles.back, pressed && controlStyles.pressed]}>
      <SymbolView name={{ ios: 'chevron.left', android: 'arrow_back', web: 'arrow_back' }} tintColor={palette.forest} size={size.tabIcon} />
    </Pressable>
  );
}
