import { fireEvent, render, screen } from '@testing-library/react-native';

import { answer, failure, offline, requestsTo } from '@/testing/fake-api';
import { savedSession, sessionWith } from '@/testing/screen';

import { EmailSignInForm } from '../email-sign-in-form';
import { AuthProvider } from '../session-context';

const open = () => render(<EmailSignInForm onBack={() => undefined} />, { wrapper: AuthProvider });

async function signIn() {
  await fireEvent.changeText(screen.getByLabelText('Email'), ' an@example.com ');
  await fireEvent.changeText(screen.getByLabelText('Mật khẩu'), 'not a real password');
  await fireEvent.press(screen.getByRole('button', { name: 'Đăng nhập' }));
}

test('signs in and saves the session', async () => {
  answer({ 'POST auth/email/password': sessionWith('access') });
  await open();
  expect(screen.getByRole('button', { name: 'Đăng nhập' })).toBeDisabled();
  await signIn();

  expect(requestsTo('POST auth/email/password')[0].body).toEqual({ email: 'an@example.com', password: 'not a real password' });
  expect(savedSession()?.refreshToken).toBe('refresh-access');
});

test.each([
  ['a wrong password', failure(401), /^Email hoặc mật khẩu không đúng/],
  ['too many tries', failure(429), 'Bạn đã thử quá nhiều lần. Hãy chờ rồi thử lại.'],
  ['a lost connection', offline, 'Chưa thể tiếp tục. Hãy thử lại sau.'],
])('explains %s and keeps what was typed', async (_, reply, text) => {
  answer({ 'POST auth/email/password': reply });
  await open();
  await signIn();

  expect(await screen.findByText(text)).toBeOnTheScreen();
  expect(screen.getByDisplayValue('not a real password')).toBeOnTheScreen();
  expect(savedSession()).toBeNull();
});

test('sets a password with the code from the email', async () => {
  answer({ 'POST auth/email/password/code': undefined, 'POST auth/email/password/reset': undefined });
  await open();
  await fireEvent.press(screen.getByText('Tạo hoặc đặt lại mật khẩu'));
  await fireEvent.changeText(screen.getByLabelText('Email'), 'an@example.com');
  await fireEvent.press(screen.getByRole('button', { name: 'Gửi mã xác nhận' }));

  await fireEvent.changeText(await screen.findByLabelText('Mã xác nhận'), '1234 5678');
  await fireEvent.changeText(screen.getByLabelText('Mật khẩu mới'), 'too short');
  expect(screen.getByRole('button', { name: 'Lưu mật khẩu' })).toBeDisabled();
  await fireEvent.changeText(screen.getByLabelText('Mật khẩu mới'), 'long enough to use');
  await fireEvent.press(screen.getByRole('button', { name: 'Lưu mật khẩu' }));

  expect(requestsTo('POST auth/email/password/reset')[0].body).toEqual({ email: 'an@example.com', code: '12345678', password: 'long enough to use' });
  expect(await screen.findByText('Đã lưu mật khẩu. Hãy đăng nhập để tiếp tục.')).toBeOnTheScreen();
});
