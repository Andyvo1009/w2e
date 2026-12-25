import { openBrowserAsync } from 'expo-web-browser';
import { View } from 'react-native';

import { apiURL, hasAPI } from '@/api/client';
import { TextAction } from '@/components/button';
import { screenStyles } from '@/styles/screens';

// The API serves these public pages. Screens hide their links when the build has no API.
export function openLegalPage(page: 'privacy' | 'terms') {
  // Rejects when the phone has no browser or one is already open.
  openBrowserAsync(`${apiURL}/${page}`).catch(() => undefined);
}

// Both pages side by side, for screens that ask the user to sign in or agree.
export function LegalLinks() {
  if (!hasAPI) return null;
  return (
    <View style={screenStyles.spread}>
      <TextAction label="Chính sách quyền riêng tư" onPress={() => openLegalPage('privacy')} />
      <TextAction label="Điều khoản sử dụng" onPress={() => openLegalPage('terms')} />
    </View>
  );
}
