import type { ReactNode } from 'react';
import { TextInput, type TextInputProps, View } from 'react-native';

import { groupStyles } from '@/styles/components';
import { palette } from '@/styles/tokens';

import { ThemedText } from './themed-text';

// A text field on a row of a Group, with its label in front.
export function FieldRow({ label, children, ...input }: TextInputProps & { label: string; children?: ReactNode }) {
  return (
    <View style={groupStyles.row}>
      <ThemedText style={groupStyles.fieldLabel}>{label}</ThemedText>
      <TextInput
        accessibilityLabel={label}
        placeholderTextColor={palette.secondary}
        selectionColor={palette.accent}
        cursorColor={palette.accent}
        style={groupStyles.input}
        {...input}
      />
      {children}
    </View>
  );
}
