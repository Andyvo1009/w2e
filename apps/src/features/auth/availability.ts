import { Platform } from 'react-native';

import { hasAPI } from '@/api/client';

export const authUnavailableReason = Platform.OS === 'web'
  ? 'Mở ứng dụng iOS hoặc Android để đăng nhập.'
  : !hasAPI ? 'Máy chủ đăng nhập chưa được cấu hình.' : null;
