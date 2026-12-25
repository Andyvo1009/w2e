import { BeVietnamPro_400Regular, BeVietnamPro_500Medium, BeVietnamPro_700Bold } from '@expo-google-fonts/be-vietnam-pro';
import { useFonts } from 'expo-font';
import { DefaultTheme, Stack, ThemeProvider } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { Platform } from 'react-native';

import { AnimatedSplashOverlay } from '@/components/animated-icon';
import { useReducedMotion } from '@/components/use-reduced-motion';
import { font, palette } from '@/styles/tokens';
import { AuthProvider, useAuth } from '@/features/auth/session-context';
// Defines the location task, which must exist as soon as the app loads.
import '@/features/recording/recorder';

SplashScreen.preventAutoHideAsync();

const navigationTheme = {
  ...DefaultTheme,
  colors: {
    ...DefaultTheme.colors,
    background: palette.canvas,
    card: palette.surface,
    primary: palette.forest,
    text: palette.forest,
    border: palette.divider,
    notification: palette.error,
  },
};

function Routes() {
  const { session, loading } = useAuth();
  const signedIn = session !== null;
  const reducedMotion = useReducedMotion();
  // The splash covers the app until the saved session is checked, so sign-in never flashes before Home.
  if (Platform.OS !== 'web' && loading) return null;

  return (
    // iOS reads the status bar color from here, not from StatusBar. Without it, dark mode gives white icons.
    <Stack screenOptions={{ headerShown: false, statusBarStyle: 'dark', animation: reducedMotion ? 'fade' : 'default' }}>
      <Stack.Protected guard={!signedIn || loading}>
        <Stack.Screen name="sign-in" />
        <Stack.Screen name="email-sign-in" />
      </Stack.Protected>
      <Stack.Protected guard={signedIn && !loading}>
        <Stack.Screen name="(signed-in)" />
        <Stack.Screen name="record" />
        <Stack.Screen name="activities/index" />
        <Stack.Screen name="activities/[id]" />
        <Stack.Screen name="activities/[id]/share" />
      </Stack.Protected>
    </Stack>
  );
}

export default function RootLayout() {
  const [fontsLoaded, fontError] = useFonts({
    [font.regular]: BeVietnamPro_400Regular,
    [font.medium]: BeVietnamPro_500Medium,
    [font.bold]: BeVietnamPro_700Bold,
  });
  if (Platform.OS !== 'web' && !fontsLoaded && !fontError) return null;

  return (
    <ThemeProvider value={navigationTheme}>
      <AuthProvider>
        <Routes />
        <AnimatedSplashOverlay />
      </AuthProvider>
    </ThemeProvider>
  );
}
