import { render, screen } from '@testing-library/react-native';
import { Text } from 'react-native';

import { CrashBoundary } from '../crash-boundary';

test('passes an error while drawing on as a fatal one', async () => {
  const app = globalThis as unknown as { ErrorUtils: { reportFatalError: (error: unknown) => void } };
  const reportFatalError = jest.spyOn(app.ErrorUtils, 'reportFatalError').mockImplementation(() => undefined);
  jest.spyOn(console, 'error').mockImplementation(() => undefined);
  const error = new Error('Broken');
  const Broken = () => { throw error; };

  await render(<CrashBoundary><Text>Ví</Text></CrashBoundary>);
  expect(screen.getByText('Ví')).toBeOnTheScreen();
  await screen.rerender(<CrashBoundary><Broken /></CrashBoundary>);
  expect(reportFatalError).toHaveBeenCalledTimes(1);
  expect(reportFatalError).toHaveBeenCalledWith(error);
  jest.restoreAllMocks();
});
