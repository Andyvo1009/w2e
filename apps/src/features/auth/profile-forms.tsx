import { useState } from 'react';
import { TextInput, View } from 'react-native';

import { ApiError } from '@/api/client';
import { Button } from '@/components/button';
import { haptics } from '@/components/haptics';
import { ThemedText } from '@/components/themed-text';
import { GoalPicker } from '@/features/activity/goal-picker';
import { suggestedGoal } from '@/features/activity/step-goal';
import { accountStyles } from '@/styles/account';
import { textStyles } from '@/styles/components';
import { screenStyles } from '@/styles/screens';
import { palette } from '@/styles/tokens';

import type { AuthUser, ProfileUpdate } from './dto';
import { useAuth } from './session-context';

const longestName = 100;

type FormProps = {
  user: AuthUser;
  // Lets the sheet or screen around the form stay open while it saves.
  pending: boolean;
  setPending: (pending: boolean) => void;
  onDone: () => void;
};

// Saves one part of the profile and keeps the rest, which the API expects as a whole.
function useSaveProfile({ user, setPending, onDone }: FormProps) {
  const { updateProfile } = useAuth();
  const [error, setError] = useState('');

  async function save(change: Partial<ProfileUpdate>) {
    setPending(true);
    setError('');
    try {
      await updateProfile({ full_name: user.full_name, daily_step_goal: user.daily_step_goal ?? null, ...change });
      onDone();
    } catch (err) {
      haptics.failed();
      setError(err instanceof ApiError && err.status === 401
        ? 'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.'
        : 'Chưa thể lưu hồ sơ. Hãy thử lại.');
    } finally {
      setPending(false);
    }
  }
  return { error, setError, save };
}

function FormError({ text }: { text: string }) {
  return text !== '' && <ThemedText accessibilityRole="alert" type="small" style={textStyles.error}>{text}</ThemedText>;
}

export function NameForm({ required = false, ...props }: FormProps & { required?: boolean }) {
  const { user, pending, onDone } = props;
  const { error, setError, save } = useSaveProfile(props);
  const [fullName, setFullName] = useState(user.full_name);

  function submit() {
    const name = fullName.trim();
    if (Array.from(name).length > longestName) {
      setError(`Tên hiển thị phải nằm trên một dòng và có tối đa ${longestName} ký tự.`);
      return;
    }
    if (required && name === '') {
      setError('Hãy nhập tên hiển thị để tiếp tục.');
      return;
    }
    if (name === user.full_name) onDone();
    else void save({ full_name: name });
  }

  return (
    <>
      <TextInput
        accessibilityLabel="Tên hiển thị"
        autoComplete="name"
        autoFocus
        editable={!pending}
        onChangeText={(name) => { setFullName(name); setError(''); }}
        onSubmitEditing={submit}
        placeholder="Tên của bạn"
        placeholderTextColor={palette.secondary}
        returnKeyType="done"
        selectionColor={palette.accent}
        cursorColor={palette.accent}
        style={accountStyles.nameInput}
        value={fullName}
      />
      <FormError text={error} />
      <Button label={pending ? 'Đang lưu…' : required ? 'Tiếp tục' : 'Lưu tên'} busy={pending} onPress={submit} />
    </>
  );
}

export function GoalForm(props: FormProps) {
  const { user, pending, onDone } = props;
  const { error, setError, save } = useSaveProfile(props);
  const saved = user.daily_step_goal ?? null;
  const [goal, setGoal] = useState(saved ?? suggestedGoal);

  return (
    <>
      <GoalPicker goal={goal} disabled={pending} onChange={(next) => { setGoal(next); setError(''); }} />
      <FormError text={error} />
      <View style={screenStyles.tight}>
        <Button label={pending ? 'Đang lưu…' : 'Lưu mục tiêu'} busy={pending} onPress={() => goal === saved ? onDone() : void save({ daily_step_goal: goal })} />
        {saved === null
          ? <Button variant="plain" label="Để sau" disabled={pending} onPress={onDone} />
          : <Button variant="plain" label="Bỏ mục tiêu" disabled={pending} onPress={() => void save({ daily_step_goal: null })} />}
      </View>
    </>
  );
}

export function DeleteAccountForm({ pending, setPending, onDone }: Omit<FormProps, 'user'>) {
  const { deleteAccount } = useAuth();
  const [error, setError] = useState('');

  async function remove() {
    setPending(true);
    setError('');
    try {
      await deleteAccount();
    } catch (err) {
      haptics.failed();
      setError(err instanceof ApiError && err.status === 401
        ? 'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.'
        : 'Chưa xác nhận được việc xóa tài khoản. Hãy kiểm tra kết nối rồi thử lại.');
    } finally {
      setPending(false);
    }
  }

  return (
    <>
      <FormError text={error} />
      <View style={screenStyles.tight}>
        <Button variant="secondary" label="Giữ tài khoản" disabled={pending} onPress={onDone} />
        <Button variant="destructive" label={pending ? 'Đang xóa tài khoản…' : 'Xóa tài khoản vĩnh viễn'} busy={pending} onPress={() => void remove()} />
      </View>
    </>
  );
}
