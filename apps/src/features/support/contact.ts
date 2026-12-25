import { Alert, Linking } from 'react-native';

import { haptics } from '@/components/haptics';

// Null when this build has no support address, so screens hide their contact action.
export const supportEmail = process.env.EXPO_PUBLIC_SUPPORT_EMAIL?.trim() || null;

// Opens a new email to support with only the subject filled in. Never put personal data in it.
export async function emailSupport(subject: string) {
  if (!supportEmail) return;
  try {
    await Linking.openURL(`mailto:${supportEmail}?subject=${encodeURIComponent(subject)}`);
  } catch {
    // The phone has no email app set up.
    haptics.failed();
    Alert.alert('Không mở được ứng dụng email', `Hãy gửi email đến ${supportEmail}.`);
  }
}
