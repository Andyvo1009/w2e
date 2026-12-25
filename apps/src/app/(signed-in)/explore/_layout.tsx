import { Stack } from 'expo-router';

import { useReducedMotion } from '@/components/use-reduced-motion';

// A voucher opened from Hôm nay still has the catalog to go back to.
export const unstable_settings = { anchor: 'index' };

export default function ExploreLayout() {
  const reducedMotion = useReducedMotion();

  return <Stack screenOptions={{ headerShown: false, animation: reducedMotion ? 'fade' : 'default' }} />;
}
