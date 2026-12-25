import * as Sentry from '@sentry/react-native';
import { Platform } from 'react-native';

import { ApiError, ConnectionError } from '@/api/client';

import { reportError, startCrashReports } from '../reporter';

type Handler = (error: unknown, fatal: boolean) => void;
type Tracker = { onUnhandled: (id: number, error: unknown) => void };

const app = globalThis as unknown as { __DEV__: boolean; ErrorUtils: object; HermesInternal?: object; fetch: unknown };
const before = { dev: app.__DEV__, errorUtils: app.ErrorUtils };
const closeApp = jest.fn();
let sent: string[];
// Where the SDK listens. It starts listening once, with the first test that starts it.
let uncaught: Handler = closeApp;
let promises: Tracker | null = null;

beforeEach(() => {
  sent = [];
  app.__DEV__ = false;
  app.ErrorUtils = { getGlobalHandler: () => uncaught, setGlobalHandler: (handler: Handler) => { uncaught = handler; } };
  // The app's JavaScript engine tells about promises that nobody handled.
  app.HermesInternal = { hasPromise: () => true, enablePromiseRejectionTracker: (tracker: Tracker) => { promises = tracker; } };
  app.fetch = async (_url: string, { body }: { body: string | Uint8Array }) => {
    sent.push(typeof body === 'string' ? body : new TextDecoder().decode(body));
    return { status: 200, headers: { get: () => null }, text: async () => '' };
  };
  process.env.EXPO_PUBLIC_SENTRY_DSN = 'https://public@reports.invalid/1';
});

afterEach(() => {
  Sentry.getCurrentScope().setClient(undefined);
  Sentry.getGlobalScope().clear();
  Sentry.getIsolationScope().clear();
  Sentry.getCurrentScope().clear();
  jest.clearAllMocks();
  app.__DEV__ = before.dev;
  app.ErrorUtils = before.errorUtils;
  delete app.HermesInternal;
  delete process.env.EXPO_PUBLIC_SENTRY_DSN;
});

async function finish() {
  await jest.advanceTimersByTimeAsync(3_000);
}

// An envelope is a header, and then a header and a body for each item.
function events() {
  return sent.map((envelope) => envelope.split('\n').map((line) => JSON.parse(line) as Record<string, unknown>))
    .map(([, item, event]) => ({ item, event }));
}

const secrets = ['eyJhbGciOi.fake.token', 'an@example.com', 'CAFE-1234-FAKE', '8123', '10.7769', '106.7009', 'user-1', '203.0.113.7', 'Nguyễn An'];

test('sends nothing without an address or from a development build', async () => {
  delete process.env.EXPO_PUBLIC_SENTRY_DSN;
  startCrashReports();
  expect(Sentry.getClient()).toBeUndefined();

  process.env.EXPO_PUBLIC_SENTRY_DSN = 'https://public@reports.invalid/1';
  app.__DEV__ = true;
  startCrashReports();
  expect(Sentry.getClient()).toBeUndefined();

  reportError(new Error('Unexpected'), 'step-sync');
  await finish();
  expect(sent).toEqual([]);
  expect(uncaught).toBe(closeApp);
});

test('sends only what is on the list, whatever the error and the app hold', async () => {
  startCrashReports();
  const all = secrets.join(' ');
  Sentry.setUser({ id: 'user-1', email: 'an@example.com', ip_address: '203.0.113.7', username: 'Nguyễn An' });
  Sentry.setTag('voucher', 'CAFE-1234-FAKE');
  Sentry.setExtra('steps', 8123);
  Sentry.setContext('place', { latitude: 10.7769, longitude: 106.7009 });
  Sentry.addBreadcrumb({ category: 'fetch', message: all, data: { url: `https://api.invalid/api/v1/vouchers?token=${secrets[0]}` } });
  const error = Object.assign(new TypeError(all, { cause: new Error(all) }), { steps: 8123, body: all });

  reportError(error, 'step-sync');
  await finish();

  expect(sent).toHaveLength(1);
  for (const secret of secrets) expect(sent[0]).not.toContain(secret);
  const [{ item, event }] = events();
  expect(item.type).toBe('event');
  expect(Object.keys(event).sort()).toEqual([
    'contexts', 'debug_meta', 'environment', 'event_id', 'exception', 'level', 'platform', 'release', 'sdk', 'tags', 'timestamp',
  ]);
  expect(event).toMatchObject({
    release: expect.stringMatching(/^dibo@/),
    platform: 'javascript',
    environment: 'production',
    tags: { area: 'step-sync' },
    contexts: { os: { name: 'iOS', version: String(Platform.Version) } },
    // Asks the service not to work out and keep the network address.
    sdk: { settings: { infer_ip: 'never' } },
  });
  const [exception, ...others] = (event.exception as { values: { type: string; stacktrace: { frames: object[] } }[] }).values;
  expect(others).toEqual([]);
  expect(exception.type).toBe('TypeError');
  expect(exception).not.toHaveProperty('value');
  expect(exception.stacktrace.frames.length).toBeGreaterThan(0);
});

test('reports an uncaught error before the app closes', async () => {
  startCrashReports();
  const error = new Error('Nguyễn An');
  uncaught(error, true);
  await finish();

  expect(events()[0].event).toMatchObject({ level: 'fatal', exception: { values: [{ type: 'Error', mechanism: { handled: false } }] } });
  expect(sent[0]).not.toContain('Nguyễn An');
  expect(closeApp).toHaveBeenCalledWith(error, true);
});

test('reports a promise that nobody handled, unless the reason was expected', async () => {
  startCrashReports();
  promises!.onUnhandled(1, new ConnectionError('The API could not be reached'));
  promises!.onUnhandled(2, new RangeError('8123'));
  await finish();

  expect(events()).toHaveLength(1);
  expect(events()[0].event).toMatchObject({ exception: { values: [{ type: 'RangeError' }] } });
  expect(sent[0]).not.toContain('8123');
});

test('reports a server error with its status only', async () => {
  startCrashReports();
  reportError(new ApiError(503, 'CAFE-1234-FAKE'), 'recording-sync');
  await finish();

  expect(events()[0].event).toMatchObject({ tags: { area: 'recording-sync', status: 503 } });
  expect(sent[0]).not.toContain('CAFE-1234-FAKE');
});

test.each([
  ['a refused request', new ApiError(409, 'sold_out')],
  ['a session that ended', new ApiError(401)],
  ['a lost connection', new ConnectionError('The API could not be reached')],
  ['a cancelled request', Object.assign(new Error('Aborted'), { name: 'AbortError' })],
  ['missing access to steps on Android', Object.assign(new Error('Failed'), { code: 'PERMISSION_ERROR' })],
  ['missing access to steps on iOS', new Error('Authorization not determined')],
  ['missing access to the location', Object.assign(new Error('Failed'), { code: 'ERR_LOCATION_UNAUTHORIZED' })],
])('does not report %s', async (_, error) => {
  startCrashReports();
  reportError(error, 'step-sync');
  await finish();

  expect(sent).toEqual([]);
});
