import { Stack } from 'expo-router';

import { useReducedMotion } from '@/components/use-reduced-motion';

export default function ExploreLayout() {
  const reducedMotion = useReducedMotion();

  return <Stack screenOptions={{ headerShown: false, animation: reducedMotion ? 'fade' : 'default' }} />;
}
