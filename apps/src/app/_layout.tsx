import { BeVietnamPro_400Regular, BeVietnamPro_500Medium, BeVietnamPro_700Bold } from '@expo-google-fonts/be-vietnam-pro';
import { useFonts } from 'expo-font';
import { DefaultTheme, Stack, ThemeProvider } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { Platform } from 'react-native';

import { AnimatedSplashOverlay } from '@/components/animated-icon';
import { font, palette } from '@/styles/tokens';
import { AuthProvider, useAuth } from '@/features/auth/session-context';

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

  return (
    <Stack screenOptions={{ headerShown: false }}>
      <Stack.Protected guard={!signedIn || loading}>
        <Stack.Screen name="sign-in" />
        <Stack.Screen name="email-sign-in" />
      </Stack.Protected>
      <Stack.Protected guard={signedIn && !loading}>
        <Stack.Screen name="(signed-in)" />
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
