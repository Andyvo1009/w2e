import { openBrowserAsync } from 'expo-web-browser';

import { apiURL, hasAPI } from '@/api/client';
import { ThemedText } from '@/components/themed-text';
import { textStyles } from '@/styles/components';

// The API serves these public pages. Screens hide their links when the build has no API.
export function openLegalPage(page: 'privacy' | 'terms') {
  // Rejects when the phone has no browser or one is already open.
  openBrowserAsync(`${apiURL}/${page}`).catch(() => undefined);
}

function LegalLink({ page }: { page: 'privacy' | 'terms' }) {
  return (
    <ThemedText accessibilityRole="link" type="small" style={textStyles.legalLink} onPress={() => openLegalPage(page)}>
      {page === 'privacy' ? 'Chính sách quyền riêng tư' : 'Điều khoản sử dụng'}
    </ThemedText>
  );
}

// The line under the sign-in buttons.
export function SignInLegalNote() {
  if (!hasAPI) return null;
  return (
    <ThemedText type="small" style={textStyles.legal}>
      Khi tiếp tục, bạn đồng ý với <LegalLink page="terms" /> và xác nhận đã đọc <LegalLink page="privacy" />.
    </ThemedText>
  );
}

// Points to both pages without asking the user to agree to anything.
export function LegalNote() {
  if (!hasAPI) return null;
  return (
    <ThemedText type="small" style={textStyles.legal}>
      Xem thêm <LegalLink page="privacy" /> và <LegalLink page="terms" />.
    </ThemedText>
  );
}
