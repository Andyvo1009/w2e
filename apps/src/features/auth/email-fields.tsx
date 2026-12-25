import { SymbolView } from 'expo-symbols';
import { useState } from 'react';
import { Pressable } from 'react-native';

import { FieldRow } from '@/components/field-row';
import { groupStyles } from '@/styles/components';
import { palette, size } from '@/styles/tokens';

const minimumPasswordLength = 15;
const maximumPasswordLength = 128;

export const passwordRule = `Mật khẩu phải có từ ${minimumPasswordLength} đến ${maximumPasswordLength} ký tự.`;

// Counts characters the same way as the API.
export function isValidPassword(password: string) {
  const { length } = Array.from(password.normalize('NFC'));
  return length >= minimumPasswordLength && length <= maximumPasswordLength;
}

type Props = {
  value: string;
  editable: boolean;
  onChangeText: (value: string) => void;
  onSubmitEditing?: () => void;
};

export function EmailField(props: Props) {
  return (
    <FieldRow
      label="Email"
      autoCapitalize="none"
      autoComplete="email"
      autoCorrect={false}
      inputMode="email"
      maxLength={254}
      placeholder="ten@example.com"
      {...props}
    />
  );
}

export function CodeField({ onChangeText, ...props }: Props) {
  return (
    <FieldRow
      label="Mã xác nhận"
      autoComplete="one-time-code"
      inputMode="numeric"
      maxLength={8}
      onChangeText={(value) => onChangeText(value.replace(/\D/g, ''))}
      placeholder="8 chữ số"
      {...props}
    />
  );
}

export function PasswordField({ creating, ...props }: Props & { creating: boolean }) {
  const [visible, setVisible] = useState(false);

  return (
    <FieldRow
      label={creating ? 'Mật khẩu mới' : 'Mật khẩu'}
      autoCapitalize="none"
      autoComplete={creating ? 'new-password' : 'current-password'}
      autoCorrect={false}
      secureTextEntry={!visible}
      returnKeyType="done"
      {...props}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={visible ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
        onPress={() => setVisible((shown) => !shown)}
        style={groupStyles.fieldAction}>
        <SymbolView
          name={visible
            ? { ios: 'eye.slash', android: 'visibility_off', web: 'visibility_off' }
            : { ios: 'eye', android: 'visibility', web: 'visibility' }}
          size={size.icon}
          tintColor={palette.secondary}
        />
      </Pressable>
    </FieldRow>
  );
}
