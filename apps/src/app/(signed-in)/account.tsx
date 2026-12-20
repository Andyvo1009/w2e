import { StatusBar } from 'expo-status-bar';
import { useState } from 'react';
import { Pressable, ScrollView, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/themed-text';
import { AuthAPIError, type AuthUser } from '@/features/auth/api';
import { useAuth } from '@/features/auth/session-context';
import { controlStyles, textStyles } from '@/styles/components';
import { screenStyles } from '@/styles/screens';
import { palette } from '@/styles/tokens';

export default function AccountScreen() {
  const { session } = useAuth();
  return session ? <AccountProfile key={session.user.id} user={session.user} /> : null;
}

function AccountProfile({ user }: { user: AuthUser }) {
  const { signOut, updateProfile } = useAuth();
  const [fullName, setFullName] = useState(user.full_name);
  const [stepGoal, setStepGoal] = useState(String(user.daily_step_goal ?? ''));
  const [pending, setPending] = useState<'save' | 'signOut' | null>(null);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);
  const dirty = fullName !== user.full_name || stepGoal !== String(user.daily_step_goal ?? '');
  const saveDisabled = !dirty || !!pending;

  async function handleSave() {
    const goalText = stepGoal.trim();
    const goal = goalText === '' ? null : Number(goalText);
    setSaved(false);
    if (goal !== null && (!/^\d+$/.test(goalText) || goal < 1 || goal > 2_147_483_647)) {
      setError('Mục tiêu bước chân phải là số nguyên dương hợp lệ.');
      return;
    }
    const name = fullName.trim();
    if (Array.from(name).length > 100) {
      setError('Tên hiển thị phải nằm trên một dòng và có tối đa 100 ký tự.');
      return;
    }
    setPending('save');
    setError('');
    try {
      const profile = await updateProfile({ full_name: name, daily_step_goal: goal });
      setFullName(profile.full_name);
      setStepGoal(String(profile.daily_step_goal ?? ''));
      setSaved(true);
    } catch (err) {
      setError(err instanceof AuthAPIError && err.status === 401
        ? 'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.'
        : 'Chưa thể lưu hồ sơ. Hãy thử lại.');
    } finally {
      setPending(null);
    }
  }

  async function handleSignOut() {
    setPending('signOut');
    setSaved(false);
    setError('');
    try {
      await signOut();
    } catch {
      setError('Chưa thể đăng xuất. Hãy kiểm tra kết nối rồi thử lại.');
    } finally {
      setPending(null);
    }
  }

  return (
    <SafeAreaView style={screenStyles.screen} edges={['top', 'left', 'right']}>
      <StatusBar style="dark" />
      <ScrollView
        contentContainerStyle={screenStyles.content}
        keyboardShouldPersistTaps="handled"
        automaticallyAdjustKeyboardInsets>
        <ThemedText accessibilityRole="header" type="title">Cá nhân</ThemedText>
        {!!user.email && (
          <View style={screenStyles.separator}>
            <ThemedText type="smallBold" style={textStyles.secondary}>Email đăng nhập</ThemedText>
            <ThemedText>{user.email}</ThemedText>
          </View>
        )}
        <View style={screenStyles.field}>
          <ThemedText type="smallBold" style={textStyles.secondary}>Tên hiển thị</ThemedText>
          <TextInput
            accessibilityLabel="Tên hiển thị"
            autoComplete="name"
            editable={!pending}
            onChangeText={(name) => { setFullName(name); setSaved(false); setError(''); }}
            style={controlStyles.input}
            value={fullName}
          />
        </View>
        <View style={screenStyles.field}>
          <ThemedText type="smallBold" style={textStyles.secondary}>Mục tiêu bước chân mỗi ngày</ThemedText>
          <TextInput
            accessibilityLabel="Mục tiêu bước chân mỗi ngày"
            editable={!pending}
            inputMode="numeric"
            onChangeText={(goal) => { setStepGoal(goal); setSaved(false); setError(''); }}
            placeholder="Chưa đặt mục tiêu"
            placeholderTextColor={palette.secondaryText}
            style={controlStyles.input}
            value={stepGoal}
          />
        </View>
        {error !== '' && (
          <ThemedText accessibilityRole="alert" type="small" style={textStyles.error}>{error}</ThemedText>
        )}
        {saved && (
          <ThemedText accessibilityLiveRegion="polite" type="small" style={textStyles.secondary}>Đã lưu hồ sơ.</ThemedText>
        )}
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ busy: pending === 'save', disabled: saveDisabled }}
          disabled={saveDisabled}
          onPress={() => void handleSave()}
          style={({ pressed }) => [controlStyles.button, controlStyles.primary, saveDisabled && controlStyles.disabled, pressed && controlStyles.pressed]}>
          <ThemedText type="smallBold" style={[controlStyles.buttonText, saveDisabled && textStyles.secondary]}>
            {pending === 'save' ? 'Đang lưu…' : 'Lưu hồ sơ'}
          </ThemedText>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ busy: pending === 'signOut', disabled: !!pending }}
          disabled={!!pending}
          onPress={() => void handleSignOut()}
          style={({ pressed }) => [controlStyles.textAction, (pressed || pending) && controlStyles.pressed]}>
          <ThemedText type="smallBold">
            {pending === 'signOut' ? 'Đang đăng xuất…' : 'Đăng xuất'}
          </ThemedText>
        </Pressable>
      </ScrollView>
    </SafeAreaView>
  );
}
