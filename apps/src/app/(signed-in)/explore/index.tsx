import { StatusBar } from 'expo-status-bar';
import { SafeAreaView } from 'react-native-safe-area-context';

import { VoucherCatalog } from '@/features/rewards/voucher-catalog';
import { screenStyles } from '@/styles/screens';

export default function ExploreScreen() {
  return (
    <SafeAreaView style={screenStyles.screen} edges={['top', 'left', 'right']}>
      <StatusBar style="dark" />
      <VoucherCatalog />
    </SafeAreaView>
  );
}
