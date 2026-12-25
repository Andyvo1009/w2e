import { useLocalSearchParams, useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useAuth } from '@/features/auth/session-context';
import { MyVoucherDetail } from '@/features/rewards/my-voucher-detail';
import { screenStyles } from '@/styles/screens';

export default function MyVoucherScreen() {
  // `redeemed` is set when the user has just redeemed this voucher.
  const { id, redeemed } = useLocalSearchParams<{ id: string; redeemed?: string }>();
  const { session } = useAuth();
  const router = useRouter();
  if (!session) return null;

  return (
    <SafeAreaView style={screenStyles.screen} edges={['top', 'left', 'right']}>
      <StatusBar style="dark" />
      <MyVoucherDetail
        key={`${session.user.id}/${id}`}
        id={id}
        justRedeemed={redeemed === '1'}
        onBack={() => router.dismissTo(redeemed === '1' ? '/wallet' : '/wallet/my-vouchers')}
      />
    </SafeAreaView>
  );
}
