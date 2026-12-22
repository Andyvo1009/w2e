import { StatusBar } from 'expo-status-bar';
import { SymbolView } from 'expo-symbols';
import { useState } from 'react';
import { Pressable, ScrollView, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/themed-text';
import { controlStyles, textStyles } from '@/styles/components';
import { screenStyles } from '@/styles/screens';
import { palette, size } from '@/styles/tokens';

import { AuthAPIError, requestEmailCode } from './api';
import { useAuth } from './session-context';

export function EmailSignInForm({ onBack }: { onBack: () => void }) {
  const { signInWithEmail } = useAuth();
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [sent, setSent] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');

  async function submit(sendCode: boolean) {
    setPending(true);
    setError('');
    try {
      if (sendCode) {
        await requestEmailCode(email.trim());
        setSent(true);
        setCode('');
      } else {
        await signInWithEmail(email.trim(), code);
      }
    } catch (err) {
      if (err instanceof AuthAPIError) {
        if (err.status === 400) return setError('Hãy nhập đúng địa chỉ email.');
        if (err.status === 401) return setError('Mã không hợp lệ hoặc đã hết hạn.');
        if (err.status === 429) return setError('Hãy chờ một phút trước khi gửi lại.');
        if (err.status === 404) return setError('Đăng nhập qua email chưa được cấu hình.');
      }
      setError('Chưa thể tiếp tục. Hãy thử lại sau.');
    } finally {
      setPending(false);
    }
  }

  const disabled = pending || (sent ? code.length !== 8 : !email.trim());
  return (
    <SafeAreaView style={screenStyles.screen}>
      <StatusBar style="dark" />
      <ScrollView
        contentContainerStyle={screenStyles.content}
        keyboardShouldPersistTaps="handled"
        automaticallyAdjustKeyboardInsets>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Quay lại"
          onPress={onBack}
          style={({ pressed }) => [controlStyles.back, pressed && controlStyles.pressed]}>
          <SymbolView
            name={{ ios: 'chevron.left', android: 'chevron_left', web: 'chevron_left' }}
            size={size.tabIcon}
            tintColor={palette.forest}
          />
        </Pressable>

        <View style={screenStyles.formHeading}>
          <ThemedText accessibilityRole="header" type="title">
            {sent ? 'Nhập mã đăng nhập' : 'Đăng nhập qua email'}
          </ThemedText>
          <ThemedText style={textStyles.secondary}>
            {sent ? `Mã 8 chữ số đã được gửi đến ${email.trim()}.` : 'Nhập email để nhận mã đăng nhập.'}
          </ThemedText>
        </View>

        <View style={screenStyles.field}>
          <ThemedText type="smallBold">{sent ? 'Mã đăng nhập' : 'Địa chỉ email'}</ThemedText>
          {sent ? (
            <TextInput
              key="code"
              accessibilityLabel="Mã đăng nhập"
              autoComplete="one-time-code"
              inputMode="numeric"
              editable={!pending}
              maxLength={8}
              onChangeText={(value) => { setCode(value.replace(/\D/g, '')); setError(''); }}
              onSubmitEditing={() => { if (!disabled) void submit(false); }}
              placeholder="8 chữ số"
              placeholderTextColor={palette.secondaryText}
              style={controlStyles.input}
              value={code}
            />
          ) : (
            <TextInput
              key="email"
              accessibilityLabel="Địa chỉ email"
              autoCapitalize="none"
              autoComplete="email"
              autoCorrect={false}
              inputMode="email"
              editable={!pending}
              maxLength={254}
              onChangeText={(value) => { setEmail(value); setError(''); }}
              onSubmitEditing={() => { if (!disabled) void submit(true); }}
              placeholder="ten@example.com"
              placeholderTextColor={palette.secondaryText}
              returnKeyType="go"
              style={controlStyles.input}
              value={email}
            />
          )}
          {error && <ThemedText accessibilityRole="alert" type="small" style={textStyles.error}>{error}</ThemedText>}
        </View>

        <Pressable
          accessibilityRole="button"
          accessibilityState={{ busy: pending, disabled }}
          disabled={disabled}
          onPress={() => void submit(!sent)}
          style={({ pressed }) => [
            controlStyles.button,
            controlStyles.primary,
            pressed && controlStyles.pressed,
            disabled && controlStyles.disabled,
          ]}>
          <ThemedText
            type="smallBold"
            style={[controlStyles.buttonText, disabled && textStyles.secondary]}>
            {pending ? 'Đang xử lý…' : sent ? 'Xác nhận mã' : 'Gửi mã đăng nhập'}
          </ThemedText>
        </Pressable>

        {sent && (
          <View style={screenStyles.field}>
            <Pressable accessibilityRole="button" disabled={pending} onPress={() => void submit(true)} style={controlStyles.textAction}>
              <ThemedText type="smallBold">Gửi lại mã</ThemedText>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              disabled={pending}
              onPress={() => { setSent(false); setError(''); }}
              style={controlStyles.textAction}>
              <ThemedText type="smallBold">Đổi địa chỉ email</ThemedText>
            </Pressable>
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}
