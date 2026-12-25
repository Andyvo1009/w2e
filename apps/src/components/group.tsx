import { Children, type ReactNode } from 'react';
import { Pressable, View } from 'react-native';

import { controlStyles, groupStyles, textStyles } from '@/styles/components';

import { Chevron } from './chevron';
import { ThemedText } from './themed-text';

// Rows on one white card, with a line between them.
export function Group({ title, children }: { title?: string; children: ReactNode }) {
  return (
    <View style={groupStyles.section}>
      {title !== undefined && <ThemedText accessibilityRole="header" type="smallBold" style={textStyles.secondary}>{title}</ThemedText>}
      <View style={groupStyles.group}>
        {Children.toArray(children).map((child, index) => (
          <View key={index}>
            {child}
            {index > 0 && <View style={groupStyles.divider} />}
          </View>
        ))}
      </View>
    </View>
  );
}

type RowProps = {
  label: string;
  detail?: string;
  value?: string;
  // Rows that open something else show an arrow.
  opens?: boolean;
  destructive?: boolean;
  disabled?: boolean;
  // A row without an action only shows information.
  onPress?: () => void;
};

export function Row({ label, detail, value, opens = true, destructive = false, disabled = false, onPress }: RowProps) {
  const accessibilityLabel = [label, detail, value].filter(Boolean).join(', ');
  const content = (
    <>
      <View style={groupStyles.text}>
        <ThemedText type="headline" style={destructive && textStyles.error}>{label}</ThemedText>
        {detail !== undefined && <ThemedText type="small" style={textStyles.secondary}>{detail}</ThemedText>}
      </View>
      {value !== undefined && <ThemedText type="small" style={[groupStyles.value, textStyles.secondary, textStyles.end]}>{value}</ThemedText>}
      {opens && onPress && <Chevron />}
    </>
  );
  if (!onPress) return <View accessible accessibilityLabel={accessibilityLabel} style={groupStyles.row}>{content}</View>;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [groupStyles.row, (pressed || disabled) && controlStyles.pressed]}>
      {content}
    </Pressable>
  );
}
