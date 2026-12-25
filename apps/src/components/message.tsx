import { View } from 'react-native';

import { textStyles } from '@/styles/components';
import { screenStyles } from '@/styles/screens';

import { Button } from './button';
import { ThemedText } from './themed-text';

type Props = {
  title: string;
  body?: string;
  action?: string;
  alert?: boolean;
  busy?: boolean;
  // For a message shown beside the screen's main action.
  secondary?: boolean;
  onPress?: () => void;
};

// Tells the user why there is nothing to show, and what they can do.
export function Message({ title, body, action, alert = false, busy = false, secondary = false, onPress }: Props) {
  return (
    <View style={[screenStyles.card, screenStyles.spaced]}>
      <View style={screenStyles.tight}>
        <ThemedText type="headline" accessibilityRole={alert ? 'alert' : undefined} style={alert && textStyles.error}>{title}</ThemedText>
        {body !== undefined && <ThemedText type="small" style={textStyles.secondary}>{body}</ThemedText>}
      </View>
      {action !== undefined && <Button label={action} variant={secondary ? 'secondary' : 'primary'} busy={busy} onPress={onPress} />}
    </View>
  );
}
