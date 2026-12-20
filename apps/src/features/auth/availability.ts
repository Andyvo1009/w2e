import { Platform } from 'react-native';

import { hasAuthAPI } from './api';

export const authUnavailableReason = Platform.OS === 'web'
  ? 'Mở ứng dụng iOS hoặc Android để đăng nhập.'
  : !hasAuthAPI ? 'Máy chủ đăng nhập chưa được cấu hình.' : null;
