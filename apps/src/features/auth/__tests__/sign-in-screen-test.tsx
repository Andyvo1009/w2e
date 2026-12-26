import { fireEvent, screen } from '@testing-library/react-native';
import { renderRouter } from 'expo-router/testing-library';

import EmailSignInScreen from '@/app/email-sign-in';
import SignInScreen from '@/app/sign-in';

import * as availability from '../availability';
import { AuthProvider } from '../session-context';

jest.mock('../availability', () => ({ __esModule: true, authUnavailableReason: null, offersEmailSignIn: false }));

const open = (initialUrl: string) => renderRouter(
  { 'sign-in': SignInScreen, 'email-sign-in': EmailSignInScreen },
  { initialUrl, wrapper: AuthProvider },
);

const offerEmail = (offered: boolean) => jest.replaceProperty(availability, 'offersEmailSignIn', offered);

test('offers only Google when the API cannot send email', async () => {
  offerEmail(false);
  await open('/sign-in');
  expect(screen.getByText('Tiếp tục với Google')).toBeOnTheScreen();
  expect(screen.queryByText('Tiếp tục với email')).not.toBeOnTheScreen();
});

test('goes back to the welcome screen when email sign-in is off', async () => {
  offerEmail(false);
  await open('/email-sign-in');
  expect(screen).toHavePathname('/sign-in');
});

test('opens email sign-in when it is on', async () => {
  offerEmail(true);
  await open('/sign-in');
  await fireEvent.press(screen.getByText('Tiếp tục với email'));
  expect(screen).toHavePathname('/email-sign-in');
});
