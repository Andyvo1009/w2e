import { Text, type TextProps } from 'react-native';

import { textStyles } from '@/styles/components';
import { typography } from '@/styles/tokens';

type ThemedTextProps = TextProps & {
  type?: keyof typeof typography;
};

export function ThemedText({ style, type = 'default', ...props }: ThemedTextProps) {
  return <Text style={[textStyles.ink, textStyles[type], style]} {...props} />;
}
