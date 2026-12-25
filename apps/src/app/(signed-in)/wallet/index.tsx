import { StatusBar } from 'expo-status-bar';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useAuth } from '@/features/auth/session-context';
import { WalletHistory } from '@/features/wallet/wallet-history';
import { screenStyles } from '@/styles/screens';

export default function WalletScreen() {
  const { session } = useAuth();
  if (!session) return null;

  return (
    <SafeAreaView style={screenStyles.screen} edges={['top', 'left', 'right']}>
      <StatusBar style="dark" />
      <WalletHistory key={session.user.id} />
    </SafeAreaView>
  );
}
