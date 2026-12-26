import { fireEvent, screen } from '@testing-library/react-native';
import { Stack } from 'expo-router';
import { renderRouter } from 'expo-router/testing-library';

import OnboardingScreen from '@/app/onboarding';
import { AuthProvider, useAuth } from '@/features/auth/session-context';
import { answer, requestsTo } from '@/testing/fake-api';
import { saveSession, sessionWith, user } from '@/testing/screen';

const newUser = { ...user, onboarded_at: null };

// Opens the setup in place of Hôm nay, like the app's own layout. The router reports no focus then.
function Routes() {
  const { session, loading } = useAuth();
  if (loading) return null;
  const onboarding = session?.user.onboarded_at === null;
  return (
    <Stack>
      <Stack.Protected guard={onboarding}><Stack.Screen name="onboarding" /></Stack.Protected>
      <Stack.Protected guard={!onboarding}><Stack.Screen name="index" /></Stack.Protected>
    </Stack>
  );
}

const Layout = () => <AuthProvider><Routes /></AuthProvider>;

test('loads the consent on the first step, so the user can agree on the third', async () => {
  saveSession({ refreshToken: 'saved', user: newUser });
  answer({
    'POST auth/refresh': { ...sessionWith('access'), user: newUser },
    'GET me/health-consent': { status: 'not_set', policy_version: null, updated_at: null },
  });
  await renderRouter({ _layout: Layout, index: () => null, onboarding: OnboardingScreen });

  expect(await screen.findByText('Phần 1/4')).toBeOnTheScreen();
  expect(requestsTo('GET me/health-consent')).toHaveLength(1);

  await fireEvent.press(screen.getByText('Tiếp tục'));
  await fireEvent.press(await screen.findByText('Lưu mục tiêu'));
  expect(await screen.findByText('Phần 3/4')).toBeOnTheScreen();
  expect(screen.getByRole('button', { name: 'Đồng ý và kết nối' })).toBeEnabled();
  expect(requestsTo('GET me/health-consent')).toHaveLength(1);
});
