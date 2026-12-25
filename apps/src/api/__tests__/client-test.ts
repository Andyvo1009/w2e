import { answer, failure, type FakeRequest, offline, requests, requestsTo, silent } from '@/testing/fake-api';

import { api, ApiError, connectSession, publicAPI } from '../client';

type Active = { userID: string; accessToken: string; expiresAt: number };

const inAnHour = () => Date.now() + 3_600_000;
let active: Active | null;
let refreshed: Active | null;
let refreshes: number;
let disconnect: () => void;

beforeEach(() => {
  active = { userID: 'user-1', accessToken: 'old', expiresAt: inAnHour() };
  refreshed = { userID: 'user-1', accessToken: 'new', expiresAt: inAnHour() };
  refreshes = 0;
  disconnect = connectSession({
    current: () => active,
    refresh: async () => {
      refreshes++;
      active = refreshed;
    },
  });
});

afterEach(() => disconnect());

const acceptsNew = ({ token }: FakeRequest) => token === 'new' ? { balance: 5 } : failure(401)({} as FakeRequest);

test('sends the access token and the query', async () => {
  answer({ 'GET vouchers/a%2Fb': { id: 'a/b' } });

  await expect(api.get(['vouchers', 'a/b'], undefined, { limit: 20, category: null, cursor: 'x&y' })).resolves.toEqual({ id: 'a/b' });
  expect(requests).toEqual([{ route: 'GET vouchers/a%2Fb', query: { limit: '20', cursor: 'x&y' }, body: undefined, token: 'old' }]);
});

test('refreshes the session once after a 401 and repeats the request', async () => {
  answer({ 'GET wallet': acceptsNew });

  await expect(api.get('wallet')).resolves.toEqual({ balance: 5 });
  expect(refreshes).toBe(1);
  expect(requests.map(({ token }) => token)).toEqual(['old', 'new']);
});

test('gives up when the refreshed session is refused too', async () => {
  answer({ 'GET wallet': failure(401, 'unauthorized') });

  await expect(api.get('wallet')).rejects.toMatchObject({ status: 401, code: 'unauthorized' });
  expect(refreshes).toBe(1);
  expect(requests).toHaveLength(2);
});

test('refreshes before the access token expires', async () => {
  active = { userID: 'user-1', accessToken: 'old', expiresAt: Date.now() + 30_000 };
  answer({ 'GET wallet': acceptsNew });

  await api.get('wallet');
  expect(requests.map(({ token }) => token)).toEqual(['new']);
});

test('never repeats a request as another user', async () => {
  refreshed = { userID: 'user-2', accessToken: 'new', expiresAt: inAnHour() };
  answer({ 'POST redemptions': failure(401) });

  await expect(api.post('redemptions', {})).rejects.toBeInstanceOf(ApiError);
  expect(requests).toHaveLength(1);
});

test('sends nothing while an expired session cannot be confirmed', async () => {
  active = { userID: 'user-1', accessToken: '', expiresAt: 0 };
  refreshed = active;

  const error = await api.get('wallet').catch((reason: unknown) => reason);
  // Not a 401, so screens treat it as a lost connection instead of signing out.
  expect(error).toBeInstanceOf(Error);
  expect(error).not.toBeInstanceOf(ApiError);
  expect(requests).toHaveLength(0);
});

test('sends nothing without a session', async () => {
  active = null;

  await expect(api.get('wallet')).rejects.toMatchObject({ status: 401 });
  expect(requests).toHaveLength(0);
});

test('stops waiting for a server that does not answer', async () => {
  answer({ 'POST auth/refresh': silent });
  const failed = expect(publicAPI.post('auth/refresh', {})).rejects.not.toBeInstanceOf(ApiError);

  await jest.advanceTimersByTimeAsync(12_000);
  await failed;
});

test('does not repeat a request after a lost connection', async () => {
  answer({ 'POST redemptions': offline });

  await expect(api.post('redemptions', {})).rejects.toThrow('Network request failed');
  expect(requestsTo('POST redemptions')).toHaveLength(1);
});
