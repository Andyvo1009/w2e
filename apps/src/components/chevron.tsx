import { SymbolView } from 'expo-symbols';

import { palette, size } from '@/styles/tokens';

export function Chevron() {
  return (
    <SymbolView
      name={{ ios: 'chevron.right', android: 'chevron_right', web: 'chevron_right' }}
      size={size.smallIcon}
      tintColor={palette.secondary}
      weight="semibold"
    />
  );
}
