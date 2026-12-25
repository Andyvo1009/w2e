import { Image } from 'expo-image';
import { SymbolView, type SymbolViewProps } from 'expo-symbols';
import { type StyleProp, View, type ViewStyle } from 'react-native';

import { rewardStyles } from '@/styles/rewards';
import { palette, size } from '@/styles/tokens';

import type { Voucher } from './dto';

const icons: Record<string, SymbolViewProps['name']> = {
  coffee: { ios: 'cup.and.saucer.fill', android: 'local_cafe', web: 'local_cafe' },
  food: { ios: 'fork.knife', android: 'restaurant', web: 'restaurant' },
  lifestyle: { ios: 'bag.fill', android: 'shopping_bag', web: 'shopping_bag' },
};
const defaultIcon: SymbolViewProps['name'] = { ios: 'ticket.fill', android: 'local_activity', web: 'local_activity' };

type Props = {
  voucher: Pick<Voucher, 'category' | 'image_url'>;
  // Photos across the screen get a larger icon.
  large?: boolean;
  style: StyleProp<ViewStyle>;
};

// Shows the partner's photo over a category icon, which stays visible when there is
// no photo or it cannot load.
export function VoucherImage({ voucher, large = false, style }: Props) {
  return (
    <View style={[style, rewardStyles.noImage]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <SymbolView name={icons[voucher.category] ?? defaultIcon} size={large ? size.tabBar : size.icon} tintColor={palette.secondary} />
      {voucher.image_url !== null && (
        <Image source={voucher.image_url} contentFit="cover" style={rewardStyles.image} />
      )}
    </View>
  );
}
