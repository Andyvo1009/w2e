import { Platform } from 'react-native';

import { hasAPI } from '@/api/client';

// Set only for builds whose API can send email, because a new account needs a code from it.
export const offersEmailSignIn = process.env.EXPO_PUBLIC_EMAIL_SIGN_IN === 'true';

export const authUnavailableReason = Platform.OS === 'web'
  ? 'Mở ứng dụng iOS hoặc Android để đăng nhập.'
  : !hasAPI ? 'Máy chủ đăng nhập chưa được cấu hình.' : null;
