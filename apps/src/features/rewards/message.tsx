import { Pressable, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { controlStyles, textStyles } from '@/styles/components';
import { screenStyles } from '@/styles/screens';

import { rewardStyles } from './styles';

type Props = { title: string; body: string; action?: string; alert?: boolean; onPress?: () => void };

export function Message({ title, body, action, alert = false, onPress }: Props) {
  return (
    <View style={[screenStyles.card, rewardStyles.message]}>
      <ThemedText accessibilityRole={alert ? 'alert' : undefined} style={alert && textStyles.error}>{title}</ThemedText>
      <ThemedText type="small" style={textStyles.secondary}>{body}</ThemedText>
      {action && (
        <Pressable
          accessibilityRole="button"
          onPress={onPress}
          style={({ pressed }) => [controlStyles.button, controlStyles.primary, pressed && controlStyles.pressed]}>
          <ThemedText type="smallBold" style={controlStyles.buttonText}>{action}</ThemedText>
        </Pressable>
      )}
    </View>
  );
}
