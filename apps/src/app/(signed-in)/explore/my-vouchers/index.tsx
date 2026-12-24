import { useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useAuth } from '@/features/auth/session-context';
import { MyVouchers } from '@/features/rewards/my-vouchers';
import { screenStyles } from '@/styles/screens';

export default function MyVouchersScreen() {
  const { session } = useAuth();
  const router = useRouter();
  if (!session) return null;

  return (
    <SafeAreaView style={screenStyles.screen} edges={['top', 'left', 'right']}>
      <StatusBar style="dark" />
      <MyVouchers
        key={session.user.id}
        onBack={() => router.dismissTo('/explore')}
        onBrowse={() => router.dismissTo('/explore')}
      />
    </SafeAreaView>
  );
}
