import { useState } from 'react';
import { Pressable, TextInput } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { controlStyles, textStyles } from '@/styles/components';
import { palette } from '@/styles/tokens';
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
    <>
      <ThemedText type="smallBold" style={textStyles.secondary}>Đăng nhập qua email</ThemedText>
      {sent ? (
        <>
          <ThemedText style={textStyles.secondary}>Nhập mã 8 chữ số đã gửi đến {email.trim()}.</ThemedText>
          <TextInput
            accessibilityLabel="Mã đăng nhập"
            autoComplete="one-time-code"
            inputMode="numeric"
            editable={!pending}
            maxLength={8}
            onChangeText={(value) => setCode(value.replace(/\D/g, ''))}
            onSubmitEditing={() => { if (!disabled) void submit(false); }}
            style={controlStyles.input}
            value={code}
          />
        </>
      ) : (
        <TextInput
          accessibilityLabel="Địa chỉ email"
          autoCapitalize="none"
          autoComplete="email"
          autoCorrect={false}
          inputMode="email"
          editable={!pending}
          maxLength={254}
          onChangeText={setEmail}
          onSubmitEditing={() => { if (!disabled) void submit(true); }}
          placeholder="Địa chỉ email"
          placeholderTextColor={palette.secondaryText}
          style={controlStyles.input}
          value={email}
        />
      )}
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
      {error && <ThemedText accessibilityRole="alert" style={textStyles.error}>{error}</ThemedText>}
      {sent && (
        <Pressable accessibilityRole="button" disabled={pending} onPress={() => void submit(true)} style={controlStyles.textAction}>
          <ThemedText type="smallBold">Gửi lại mã</ThemedText>
        </Pressable>
      )}
      <Pressable
        accessibilityRole="button"
        disabled={pending}
        onPress={sent ? () => { setSent(false); setError(''); } : onBack}
        style={controlStyles.textAction}>
        <ThemedText type="smallBold">
          {sent ? 'Đổi địa chỉ email' : 'Quay lại'}
        </ThemedText>
      </Pressable>
    </>
  );
}
