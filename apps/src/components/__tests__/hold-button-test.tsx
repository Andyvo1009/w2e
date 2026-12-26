import { act, fireEvent, render, screen, userEvent } from '@testing-library/react-native';
import { Platform } from 'react-native';

import { duration } from '@/styles/tokens';

import { HoldButton } from '../hold-button';
import { useReducedMotion } from '../use-reduced-motion';

jest.mock('../use-reduced-motion', () => ({ useReducedMotion: jest.fn(() => false) }));

const onAssistivePress = jest.fn();
const onHold = jest.fn(async () => true);

beforeEach(() => {
  jest.useFakeTimers();
  jest.clearAllMocks();
});

const show = (disabled = false) => render(
  <HoldButton
    icon="stop.fill"
    label="Giữ để kết thúc"
    accessibilityLabel="Kết thúc"
    holdingLabel="Giữ tiếp…"
    hint="Hỏi lại"
    disabled={disabled}
    onAssistivePress={onAssistivePress}
    onHold={onHold}
  />,
);
const button = () => screen.getByRole('button', { name: 'Kết thúc' });
const wait = (time: number) => act(() => jest.advanceTimersByTimeAsync(time));

test('acts once when it is held to the end', async () => {
  await show();
  await fireEvent(button(), 'longPress');
  expect(screen.getByText('Giữ tiếp…')).toBeOnTheScreen();

  await wait(duration.hold - 1);
  expect(onHold).not.toHaveBeenCalled();
  await wait(1);
  await fireEvent(button(), 'pressOut');
  await wait(duration.hold * 2);
  expect(onHold).toHaveBeenCalledTimes(1);
  expect(onAssistivePress).not.toHaveBeenCalled();
});

test('stays full after it worked, and can be held again after it failed', async () => {
  onHold.mockResolvedValueOnce(false);
  await show();
  await fireEvent(button(), 'longPress');
  await wait(duration.hold);
  expect(screen.getByText('Giữ để kết thúc')).toBeOnTheScreen();
  expect(button()).toBeEnabled();

  await fireEvent(button(), 'longPress');
  await wait(duration.hold);
  expect(onHold).toHaveBeenCalledTimes(2);
  expect(screen.getByText('Giữ tiếp…')).toBeOnTheScreen();
  expect(button()).toBeDisabled();
});

test('does nothing when it is let go early, and starts over the next time', async () => {
  await show();
  await fireEvent(button(), 'longPress');
  await wait(duration.hold - 100);
  await fireEvent(button(), 'pressOut');
  expect(screen.getByText('Giữ để kết thúc')).toBeOnTheScreen();
  await wait(duration.hold * 2);
  expect(onHold).not.toHaveBeenCalled();

  await fireEvent(button(), 'longPress');
  await wait(duration.hold - 100);
  expect(onHold).not.toHaveBeenCalled();
  await wait(100);
  expect(onHold).toHaveBeenCalledTimes(1);
});

test('does nothing when it is tapped', async () => {
  const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime });
  await show();
  await user.press(button());
  await user.press(button());
  await wait(duration.hold * 2);
  expect(screen.getByText('Giữ để kết thúc')).toBeOnTheScreen();
  expect(onAssistivePress).not.toHaveBeenCalled();
  expect(onHold).not.toHaveBeenCalled();
});

test.each([
  ['ios', 'accessibilityTap'],
  ['android', 'accessibilityAction'],
] as const)('lets a screen reader on %s press it', async (system, event) => {
  jest.replaceProperty(Platform, 'OS', system);
  await show();
  await fireEvent(button(), event, { nativeEvent: { actionName: 'activate' } });
  expect(onAssistivePress).toHaveBeenCalledTimes(1);
  expect(onHold).not.toHaveBeenCalled();
});

test('does not act after it has left the screen', async () => {
  await show();
  await fireEvent(button(), 'longPress');
  await screen.unmount();
  await wait(duration.hold * 2);
  expect(onHold).not.toHaveBeenCalled();
});

test('cannot be pressed or held while disabled', async () => {
  await show(true);
  await fireEvent(button(), 'accessibilityTap');
  await fireEvent(button(), 'longPress');
  await wait(duration.hold);
  expect(button()).toBeDisabled();
  expect(onAssistivePress).not.toHaveBeenCalled();
  expect(onHold).not.toHaveBeenCalled();
});

test('needs the same hold with reduced motion', async () => {
  jest.mocked(useReducedMotion).mockReturnValue(true);
  await show();
  await fireEvent(button(), 'longPress');
  expect(screen.getByText('Giữ tiếp…')).toBeOnTheScreen();
  await wait(duration.hold);
  expect(onHold).toHaveBeenCalledTimes(1);
});
