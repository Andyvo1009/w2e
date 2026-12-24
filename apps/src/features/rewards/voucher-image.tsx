import { Image } from 'expo-image';
import { SymbolView, type SymbolViewProps } from 'expo-symbols';
import { type StyleProp, View, type ViewStyle } from 'react-native';

import { palette } from '@/styles/tokens';

import type { Voucher } from './api';
import { rewardStyles } from './styles';

const icons: Record<string, SymbolViewProps['name']> = {
  coffee: { ios: 'cup.and.saucer', android: 'local_cafe', web: 'local_cafe' },
  food: { ios: 'fork.knife', android: 'restaurant', web: 'restaurant' },
  lifestyle: { ios: 'bag', android: 'shopping_bag', web: 'shopping_bag' },
};
const defaultIcon: SymbolViewProps['name'] = { ios: 'ticket', android: 'local_activity', web: 'local_activity' };

// Shows the partner's photo over a category icon, which stays visible when there is
// no photo or it cannot load.
export function VoucherImage({ voucher, style }: { voucher: Pick<Voucher, 'category' | 'image_url'>; style: StyleProp<ViewStyle> }) {
  return (
    <View style={[style, rewardStyles.noImage]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <SymbolView name={icons[voucher.category] ?? defaultIcon} size={40} tintColor={palette.secondaryText} />
      {voucher.image_url !== null && (
        <Image source={voucher.image_url} contentFit="cover" style={{ position: 'absolute', inset: 0 }} />
      )}
    </View>
  );
}
