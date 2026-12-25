import { StatusBar } from 'expo-status-bar';
import { SymbolView } from 'expo-symbols';
import { useState } from 'react';
import { KeyboardAvoidingView, Pressable, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ApiError } from '@/api/client';
import { BackButton } from '@/components/back-button';
import { Button, TextAction } from '@/components/button';
import { FieldRow } from '@/components/field-row';
import { Group } from '@/components/group';
import { haptics } from '@/components/haptics';
import { Heading } from '@/components/heading';
import { ThemedText } from '@/components/themed-text';
import { groupStyles, textStyles } from '@/styles/components';
import { screenStyles } from '@/styles/screens';
import { palette, size } from '@/styles/tokens';

import { requestPasswordCode, setEmailPassword } from './api';
import { useAuth } from './session-context';

const minimumPasswordLength = 15;
const maximumPasswordLength = 128;

type Stage = 'signIn' | 'requestCode' | 'setPassword';

const headings = {
  signIn: 'Đăng nhập',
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
    ? 'Nếu bạn từng đăng nhập bằng mã qua email, hãy tạo mật khẩu trước.'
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
      haptics.failed();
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
      <KeyboardAvoidingView behavior="padding" style={screenStyles.flex}>
        <ScrollView contentContainerStyle={screenStyles.content} keyboardShouldPersistTaps="handled">
          <BackButton disabled={pending} onPress={back} />
          <Heading title={headings[stage]} subtitle={subtitle} />
          <Group>
            {creatingPassword ? (
              <FieldRow
                key="code"
                label="Mã xác nhận"
                autoComplete="one-time-code"
                inputMode="numeric"
                editable={!pending}
                maxLength={8}
                onChangeText={(value) => { setCode(value.replace(/\D/g, '')); setError(''); }}
                placeholder="8 chữ số"
                value={code}
              />
            ) : (
              <FieldRow
                key="email"
                label="Email"
                autoCapitalize="none"
                autoComplete="email"
                autoCorrect={false}
                inputMode="email"
                editable={!pending}
                maxLength={254}
                onChangeText={(value) => { setEmail(value); setError(''); }}
                onSubmitEditing={stage === 'requestCode' && !disabled ? () => void submit() : undefined}
                placeholder="ten@example.com"
                value={email}
              />
            )}
            {stage !== 'requestCode' && (
              <FieldRow
                key={stage}
                label={passwordLabel}
                autoCapitalize="none"
                autoComplete={creatingPassword ? 'new-password' : 'current-password'}
                autoCorrect={false}
                editable={!pending}
                secureTextEntry={!visiblePassword}
                onChangeText={(value) => { setPassword(value); setError(''); }}
                onSubmitEditing={() => { if (!disabled) void submit(); }}
                returnKeyType="done"
                value={password}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={visiblePassword ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
                  onPress={() => setVisiblePassword((visible) => !visible)}
                  style={groupStyles.fieldAction}>
                  <SymbolView
                    name={visiblePassword
                      ? { ios: 'eye.slash', android: 'visibility_off', web: 'visibility_off' }
                      : { ios: 'eye', android: 'visibility', web: 'visibility' }}
                    size={size.icon}
                    tintColor={palette.secondary}
                  />
                </Pressable>
              </FieldRow>
            )}
          </Group>
          {creatingPassword && (
            <ThemedText type="small" style={textStyles.secondary}>
              Mật khẩu dài từ {minimumPasswordLength} đến {maximumPasswordLength} ký tự.
            </ThemedText>
          )}
          {error !== '' && <ThemedText accessibilityRole="alert" type="small" style={textStyles.error}>{error}</ThemedText>}
          {notice !== '' && <ThemedText accessibilityLiveRegion="polite" type="small">{notice}</ThemedText>}
          {stage === 'signIn' && <TextAction label="Tạo hoặc đặt lại mật khẩu" disabled={pending} onPress={() => moveTo('requestCode')} />}
          {creatingPassword && <TextAction label="Gửi lại mã" disabled={pending} onPress={() => void submit('requestCode')} />}
        </ScrollView>
        <View style={screenStyles.footer}>
          <Button label={pending ? 'Đang xử lý…' : actions[stage]} busy={pending} disabled={disabled} onPress={() => void submit()} />
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
