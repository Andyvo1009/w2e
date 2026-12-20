import { Link } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useState } from 'react';
import { Pressable, ScrollView } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/themed-text';
import { authStyles } from '@/features/auth/screen-styles';
import { useAuth } from '@/features/auth/session-context';

export default function AccountScreen() {
  const { session, signOut } = useAuth();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState(false);

  async function handleSignOut() {
    setPending(true);
    setError(false);
    try {
      await signOut();
    } catch {
      setError(true);
    } finally {
      setPending(false);
    }
  }

  return (
    <SafeAreaView style={authStyles.screen}>
      <StatusBar style="dark" />
      <ScrollView contentContainerStyle={authStyles.content}>
        <Link href="/" replace asChild>
          <Pressable accessibilityRole="link">
            <ThemedText type="smallBold" style={authStyles.link}>Quay lại</ThemedText>
          </Pressable>
        </Link>
        <ThemedText accessibilityRole="header" style={authStyles.heading}>Tài khoản</ThemedText>
        {!!session?.user.full_name && <ThemedText style={authStyles.description}>{session.user.full_name}</ThemedText>}
        {!!session?.user.email && <ThemedText style={authStyles.description}>{session.user.email}</ThemedText>}
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ busy: pending, disabled: pending }}
          disabled={pending}
          onPress={() => void handleSignOut()}
          style={({ pressed }) => [authStyles.button, (pressed || pending) && authStyles.disabled]}>
          <ThemedText type="smallBold" style={authStyles.buttonText}>
            {pending ? 'Đang đăng xuất…' : 'Đăng xuất'}
          </ThemedText>
        </Pressable>
        {error && (
          <ThemedText accessibilityRole="alert" type="small" style={authStyles.error}>
            Chưa thể đăng xuất. Hãy kiểm tra kết nối rồi thử lại.
          </ThemedText>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}
