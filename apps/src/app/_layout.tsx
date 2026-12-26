// Comes first, so an error while the rest of the app loads is reported too.
import '@/features/crash-reports/start';
import { DefaultTheme, Stack, ThemeProvider } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { Platform } from 'react-native';

import { AnimatedSplashOverlay } from '@/components/animated-icon';
import { useReducedMotion } from '@/components/use-reduced-motion';
import { palette } from '@/styles/tokens';
import { AuthProvider, useAuth } from '@/features/auth/session-context';
// Defines the location task, which must exist as soon as the app loads.
import '@/features/recording/recorder';
import { CrashBoundary } from '@/features/crash-reports/crash-boundary';
import { useForgetToday } from '@/features/activity/use-forget-today';
import { useRecordingSync } from '@/features/recording/use-recording-sync';

SplashScreen.preventAutoHideAsync();

const navigationTheme = {
  ...DefaultTheme,
  colors: {
    ...DefaultTheme.colors,
    background: palette.canvas,
    card: palette.surface,
    primary: palette.accent,
    text: palette.ink,
    border: palette.track,
    notification: palette.error,
  },
};

function Routes() {
  const { session, loading } = useAuth();
  const signedIn = session !== null;
  // Only null counts: the value is missing in a profile saved before this setup existed.
  const onboarding = session?.user.onboarded_at === null;
  const reducedMotion = useReducedMotion();
  useRecordingSync(session?.user.id ?? null);
  useForgetToday(!signedIn && !loading);
  // The splash covers the app until the saved session is checked, so sign-in never flashes before Home.
  if (Platform.OS !== 'web' && loading) return null;

  return (
    // iOS reads the status bar color from here, not from StatusBar. Without it, dark mode gives white icons.
    <Stack screenOptions={{ headerShown: false, statusBarStyle: 'dark', animation: reducedMotion ? 'fade' : 'default' }}>
      <Stack.Protected guard={!signedIn || loading}>
        <Stack.Screen name="sign-in" />
        <Stack.Screen name="email-sign-in" />
      </Stack.Protected>
      <Stack.Protected guard={signedIn && onboarding && !loading}>
        <Stack.Screen name="onboarding" />
      </Stack.Protected>
      <Stack.Protected guard={signedIn && !onboarding && !loading}>
        <Stack.Screen name="(signed-in)" />
        <Stack.Screen name="record" />
        <Stack.Screen name="streak" />
        <Stack.Screen name="challenge" />
        <Stack.Screen name="activities/index" />
        <Stack.Screen name="activities/[id]" />
        <Stack.Screen name="activities/[id]/share" />
      </Stack.Protected>
    </Stack>
  );
}

export default function RootLayout() {
  return (
    <CrashBoundary>
      <ThemeProvider value={navigationTheme}>
        <AuthProvider>
          <Routes />
          <AnimatedSplashOverlay />
        </AuthProvider>
      </ThemeProvider>
    </CrashBoundary>
  );
}
