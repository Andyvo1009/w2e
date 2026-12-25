import { act, renderHook, waitFor } from '@testing-library/react-native';

import { fetchBalance } from '@/features/wallet/api';
import { reopenApp } from '@/testing/app-state';
import { answer, failure, offline, requestsTo, silent } from '@/testing/fake-api';
import { savedSession, saveSession, sessionWith, user } from '@/testing/screen';

import { AuthProvider, useAuth } from '../session-context';
import { onReconnected } from '../session-changes';

const launch = () => renderHook(useAuth, { wrapper: AuthProvider });

test('asks to sign in when no session is saved', async () => {
  const { result } = await launch();

  await waitFor(() => expect(result.current.loading).toBe(false));
  expect(result.current).toMatchObject({ session: null, recoveryMessage: null });
  expect(requestsTo('POST auth/refresh')).toHaveLength(0);
});

test('restores the saved session and keeps the new refresh token', async () => {
  saveSession({ refreshToken: 'saved', user });
  answer({ 'POST auth/refresh': sessionWith('access') });
  const { result } = await launch();

  await waitFor(() => expect(result.current.session?.accessToken).toBe('access'));
  expect(requestsTo('POST auth/refresh')[0].body).toEqual({ refresh_token: 'saved' });
  expect(savedSession()).toEqual({ refreshToken: 'refresh-access', user });
});

test('opens offline as the saved user, and confirms the session when the app is opened again', async () => {
  saveSession({ refreshToken: 'saved', user });
  answer({ 'POST auth/refresh': offline });
  const { result } = await launch();

  await waitFor(() => expect(result.current.loading).toBe(false));
  expect(result.current).toMatchObject({ session: { user, accessToken: '' }, recoveryMessage: null });
  expect(savedSession()).toEqual({ refreshToken: 'saved', user });

  const reconnected = jest.fn();
  const unsubscribe = onReconnected(reconnected);
  answer({ 'POST auth/refresh': sessionWith('access') });
  await reopenApp();
  unsubscribe();

  expect(result.current.session?.accessToken).toBe('access');
  expect(reconnected).toHaveBeenCalledTimes(1);
});

test('opens as the saved user when the server is slow', async () => {
  saveSession({ refreshToken: 'saved', user });
  answer({ 'POST auth/refresh': silent });
  const { result } = await launch();

  await act(() => jest.advanceTimersByTimeAsync(2_900));
  expect(result.current).toMatchObject({ session: null, loading: true });
  await act(() => jest.advanceTimersByTimeAsync(200));
  expect(result.current).toMatchObject({ session: { user }, loading: false });
});

test('keeps the user signed in when the server fails', async () => {
  saveSession({ refreshToken: 'saved', user });
  answer({ 'POST auth/refresh': failure(503) });
  const { result } = await launch();

  await waitFor(() => expect(result.current.session?.user).toEqual(user));
  expect(savedSession()?.refreshToken).toBe('saved');
});

test('signs out when the server ended the session', async () => {
  saveSession({ refreshToken: 'saved', user });
  answer({ 'POST auth/refresh': failure(401, 'invalid_session') });
  const { result } = await launch();

  await waitFor(() => expect(result.current.recoveryMessage).toBe('Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.'));
  expect(result.current.session).toBeNull();
  expect(savedSession()).toBeNull();
});

test('refreshes a minute before the access token expires', async () => {
  saveSession({ refreshToken: 'saved', user });
  answer({ 'POST auth/refresh': sessionWith('first', 900) });
  const { result } = await launch();
  await waitFor(() => expect(result.current.session?.accessToken).toBe('first'));

  answer({ 'POST auth/refresh': sessionWith('second', 900) });
  await act(() => jest.advanceTimersByTimeAsync(830_000));
  expect(result.current.session?.accessToken).toBe('first');
  await act(() => jest.advanceTimersByTimeAsync(11_000));
  expect(result.current.session?.accessToken).toBe('second');
  // Each refresh token works once, so the second call has to send the new one.
  expect(requestsTo('POST auth/refresh').map(({ body }) => body)).toEqual([{ refresh_token: 'saved' }, { refresh_token: 'refresh-first' }]);
});

test('refreshes once for requests that are refused together', async () => {
  saveSession({ refreshToken: 'saved', user });
  answer({
    'POST auth/refresh': sessionWith('first'),
    'GET wallet': ({ token }: { token: string }) => token === 'second' ? { balance: 5 } : failure(401)({} as never),
  });
  const { result } = await launch();
  await waitFor(() => expect(result.current.session?.accessToken).toBe('first'));

  answer({ 'POST auth/refresh': sessionWith('second') });
  await act(async () => {
    await expect(Promise.all([fetchBalance(), fetchBalance()])).resolves.toEqual([{ balance: 5 }, { balance: 5 }]);
  });
  expect(requestsTo('POST auth/refresh')).toHaveLength(2);
});

test('signs out without a connection', async () => {
  saveSession({ refreshToken: 'saved', user });
  answer({ 'POST auth/refresh': sessionWith('access'), 'POST auth/logout': offline });
  const { result } = await launch();
  await waitFor(() => expect(result.current.session).not.toBeNull());

  await act(() => result.current.signOut());
  expect(result.current).toMatchObject({ session: null, recoveryMessage: null });
  expect(savedSession()).toBeNull();
});
