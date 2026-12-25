import { Stack } from 'expo-router';

import { useReducedMotion } from '@/components/use-reduced-motion';

// A voucher opened right after redeeming it still has the wallet to go back to.
export const unstable_settings = { anchor: 'index' };

export default function WalletLayout() {
  const reducedMotion = useReducedMotion();

  return <Stack screenOptions={{ headerShown: false, animation: reducedMotion ? 'fade' : 'default' }} />;
}
