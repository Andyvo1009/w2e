import { StatusBar } from 'expo-status-bar';
import { SymbolView } from 'expo-symbols';
import { useState } from 'react';
import { Pressable, ScrollView, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ApiError } from '@/api/client';
import { ThemedText } from '@/components/themed-text';
import { controlStyles, textStyles } from '@/styles/components';
import { screenStyles } from '@/styles/screens';
import { palette, size } from '@/styles/tokens';

import { requestPasswordCode, setEmailPassword } from './api';
import { useAuth } from './session-context';

const minimumPasswordLength = 15;
const maximumPasswordLength = 128;

type Stage = 'signIn' | 'requestCode' | 'setPassword';

const headings = {
  signIn: 'Đăng nhập qua email',
  requestCode: 'Tạo hoặc đặt lại mật khẩu',
  setPassword: 'Đặt mật khẩu',
} as const;

const actions = {
  signIn: 'Đăng nhập',
  requestCode: 'Gửi mã xác nhận',
  setPassword: 'Lưu mật khẩu',
} as const;

export function EmailSignInForm({ onBack }: { onBack: () => void }) {
  const { signInWithPassword } = useAuth();
  const [stage, setStage] = useState<Stage>('signIn');
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [visiblePassword, setVisiblePassword] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const creatingPassword = stage === 'setPassword';
  const passwordLength = Array.from(password.normalize('NFC')).length;
  const passwordValid = passwordLength >= minimumPasswordLength && passwordLength <= maximumPasswordLength;
  const disabled = pending || !email.trim() ||
    (stage === 'signIn' && !password) ||
    (creatingPassword && (code.length !== 8 || !passwordValid));
  const passwordLabel = creatingPassword ? 'Mật khẩu mới' : 'Mật khẩu';
  const subtitle = stage === 'signIn'
    ? 'Từng đăng nhập bằng mã qua email? Hãy tạo mật khẩu cho tài khoản đó trước.'
    : creatingPassword ? `Mã xác nhận đã được gửi đến ${email.trim()}.` : 'Nhập email để nhận mã xác nhận.';

  function moveTo(next: Stage) {
    setStage(next);
    setPassword('');
    setCode('');
    setVisiblePassword(false);
    setError('');
    setNotice('');
  }

  async function submit(action: Stage = stage) {
    if (pending) return;
    setPending(true);
    setError('');
    setNotice('');
    try {
      if (action === 'requestCode') {
        await requestPasswordCode(email.trim());
        if (stage === 'requestCode') moveTo('setPassword');
        else {
          setCode('');
          setNotice('Đã gửi mã mới.');
        }
      } else if (action === 'setPassword') {
        await setEmailPassword(email.trim(), code, password);
        moveTo('signIn');
        setNotice('Đã lưu mật khẩu. Hãy đăng nhập để tiếp tục.');
      } else {
        await signInWithPassword(email.trim(), password);
      }
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.status === 401) {
          setError(action === 'signIn'
            ? 'Email hoặc mật khẩu không đúng. Nếu chưa có mật khẩu, hãy chọn “Tạo hoặc đặt lại mật khẩu”.'
            : 'Mã xác nhận không đúng hoặc đã hết hạn.');
          return;
        }
        if (err.status === 400 && action === 'requestCode') {
          setError('Hãy nhập đúng địa chỉ email.');
          return;
        }
        if (err.status === 400 && action === 'setPassword') {
          setError(`Mật khẩu phải có từ ${minimumPasswordLength} đến ${maximumPasswordLength} ký tự.`);
          return;
        }
        if (err.status === 429) {
          setError(action === 'signIn'
            ? 'Bạn đã thử quá nhiều lần. Hãy chờ rồi thử lại.'
            : 'Hãy chờ một phút trước khi gửi lại mã.');
          return;
        }
        if (err.status === 404) {
          setError('Tính năng này chưa được cấu hình trên máy chủ.');
          return;
        }
      }
      setError('Chưa thể tiếp tục. Hãy thử lại sau.');
    } finally {
      setPending(false);
    }
  }

  function back() {
    if (stage === 'signIn') onBack();
    else moveTo(creatingPassword ? 'requestCode' : 'signIn');
  }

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
          disabled={pending}
          onPress={back}
          style={({ pressed }) => [controlStyles.back, pressed && controlStyles.pressed]}>
          <SymbolView
            name={{ ios: 'chevron.left', android: 'chevron_left', web: 'chevron_left' }}
            size={size.tabIcon}
            tintColor={palette.forest}
          />
        </Pressable>

        <View style={screenStyles.formHeading}>
          <ThemedText accessibilityRole="header" type="title">{headings[stage]}</ThemedText>
          <ThemedText style={textStyles.secondary}>
            {subtitle}
          </ThemedText>
        </View>

        {creatingPassword ? (
          <View style={screenStyles.field}>
            <ThemedText type="smallBold">Mã xác nhận</ThemedText>
            <TextInput
              key="code"
              accessibilityLabel="Mã xác nhận"
              autoComplete="one-time-code"
              inputMode="numeric"
              editable={!pending}
              maxLength={8}
              onChangeText={(value) => { setCode(value.replace(/\D/g, '')); setError(''); }}
              placeholder="8 chữ số"
              placeholderTextColor={palette.secondaryText}
              style={controlStyles.input}
              value={code}
            />
          </View>
        ) : (
          <View style={screenStyles.field}>
            <ThemedText type="smallBold">Địa chỉ email</ThemedText>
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
              onSubmitEditing={stage === 'requestCode' && !disabled ? () => void submit() : undefined}
              placeholder="ten@example.com"
              placeholderTextColor={palette.secondaryText}
              style={controlStyles.input}
              value={email}
            />
          </View>
        )}

        {stage !== 'requestCode' && (
          <View style={screenStyles.field}>
            <ThemedText type="smallBold">{passwordLabel}</ThemedText>
            <View style={controlStyles.passwordRow}>
              <TextInput
                key={stage}
                accessibilityLabel={passwordLabel}
                autoCapitalize="none"
                autoComplete={creatingPassword ? 'new-password' : 'current-password'}
                autoCorrect={false}
                editable={!pending}
                secureTextEntry={!visiblePassword}
                onChangeText={(value) => { setPassword(value); setError(''); }}
                onSubmitEditing={() => { if (!disabled) void submit(); }}
                returnKeyType="done"
                style={controlStyles.passwordInput}
                value={password}
              />
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={visiblePassword ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
                onPress={() => setVisiblePassword((visible) => !visible)}
                style={controlStyles.passwordVisibility}>
                <SymbolView
                  name={visiblePassword
                    ? { ios: 'eye.slash', android: 'visibility_off', web: 'visibility_off' }
                    : { ios: 'eye', android: 'visibility', web: 'visibility' }}
                  size={size.tabIcon}
                  tintColor={palette.forest}
                />
              </Pressable>
            </View>
            {creatingPassword && (
              <ThemedText type="caption" style={textStyles.secondary}>
                Từ {minimumPasswordLength} đến {maximumPasswordLength} ký tự.
              </ThemedText>
            )}
          </View>
        )}

        {error !== '' && <ThemedText accessibilityRole="alert" type="small" style={textStyles.error}>{error}</ThemedText>}
        {notice !== '' && <ThemedText accessibilityLiveRegion="polite" type="small">{notice}</ThemedText>}

        <Pressable
          accessibilityRole="button"
          accessibilityState={{ busy: pending, disabled }}
          disabled={disabled}
          onPress={() => void submit()}
          style={({ pressed }) => [
            controlStyles.button,
            controlStyles.primary,
            disabled && controlStyles.disabled,
            pressed && controlStyles.pressed,
          ]}>
          <ThemedText type="smallBold" style={[controlStyles.buttonText, disabled && textStyles.secondary]}>
            {pending ? 'Đang xử lý…' : actions[stage]}
          </ThemedText>
        </Pressable>

        {stage === 'signIn' && (
          <Pressable accessibilityRole="button" disabled={pending} onPress={() => moveTo('requestCode')} style={controlStyles.textAction}>
            <ThemedText type="smallBold">Tạo hoặc đặt lại mật khẩu</ThemedText>
          </Pressable>
        )}
        {creatingPassword && (
          <Pressable accessibilityRole="button" disabled={pending} onPress={() => void submit('requestCode')} style={controlStyles.textAction}>
            <ThemedText type="smallBold">Gửi lại mã</ThemedText>
          </Pressable>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}
