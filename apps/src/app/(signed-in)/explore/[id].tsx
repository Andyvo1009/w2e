import { useLocalSearchParams, useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaView } from 'react-native-safe-area-context';

import { VoucherDetail } from '@/features/rewards/voucher-detail';
import { screenStyles } from '@/styles/screens';

export default function VoucherScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();

  const openRedeemed = (redemptionID: string) => {
    // Ưu đãi goes back to the catalog, and the code opens in the wallet, where it is kept.
    router.dismissTo('/explore');
    router.navigate({ pathname: '/wallet/my-vouchers/[id]', params: { id: redemptionID, redeemed: '1' } }, { withAnchor: true });
  };

  return (
    <SafeAreaView style={screenStyles.screen} edges={['top', 'left', 'right']}>
      <StatusBar style="dark" />
      <VoucherDetail id={id} onBack={() => router.dismissTo('/explore')} onRedeemed={openRedeemed} />
    </SafeAreaView>
  );
}
