import { fireEvent, render, screen } from '@testing-library/react-native';
import { openBrowserAsync } from 'expo-web-browser';

import { LegalNote, SignInLegalNote } from '../legal';

jest.mock('expo-web-browser', () => ({ openBrowserAsync: jest.fn(async () => undefined) }));

test.each([
  ['sign-in', SignInLegalNote],
  ['health consent', LegalNote],
])('opens each page from the %s note', async (_, Note) => {
  await render(<Note />);

  await fireEvent.press(screen.getByText('Điều khoản sử dụng'));
  expect(openBrowserAsync).toHaveBeenLastCalledWith('https://api.invalid/terms');
  await fireEvent.press(screen.getByText('Chính sách quyền riêng tư'));
  expect(openBrowserAsync).toHaveBeenLastCalledWith('https://api.invalid/privacy');
});
