import { useLocalSearchParams, useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaView } from 'react-native-safe-area-context';

import { VoucherDetail } from '@/features/rewards/voucher-detail';
import { screenStyles } from '@/styles/screens';

export default function VoucherScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();

  return (
    <SafeAreaView style={screenStyles.screen} edges={['top', 'left', 'right']}>
      <StatusBar style="dark" />
      <VoucherDetail
        id={id}
        onBack={() => router.dismissTo('/explore')}
        onRedeemed={(redemptionID) => router.replace({ pathname: '/explore/my-vouchers/[id]', params: { id: redemptionID } })}
      />
    </SafeAreaView>
  );
}
