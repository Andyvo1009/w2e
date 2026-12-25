import { ConnectionError, connectSession } from '@/api/client';
import { answer, failure, offline, requestsTo } from '@/testing/fake-api';
import { phone } from '@/testing/fake-recorder';
import { fix } from '@/testing/track';

import { syncRecordings, toUpload } from '../sync';

const startedAt = Date.parse('2026-12-23T00:00:00Z');
const recording = (id: string) => ({
  id, kind: 'walk' as const, status: 'finished' as const, interrupted: false, startedAt, endedAt: startedAt + 600_000, recordedMs: 540_900, segmentStartedAt: null, upload: 'pending' as const,
});
const agreed = { status: 'granted', policy_version: 1, updated_at: '2026-12-01T00:00:00Z' };
const sync = () => syncRecordings('user-1', new AbortController().signal);
let disconnect: () => void;

beforeEach(() => {
  disconnect = connectSession({ current: () => ({ userID: 'user-1', accessToken: 'access', expiresAt: Infinity }), refresh: async () => undefined });
  phone.uploads = [recording('a'), recording('b')];
  answer({ 'GET me/recording-consent': agreed, 'POST recordings': {} });
});

afterEach(() => disconnect());

test('sends finished recordings after the user agreed', async () => {
  await sync();

  expect(requestsTo('POST recordings').map(({ body }) => (body as { id: string }).id)).toEqual(['a', 'b']);
  expect(phone.decisions).toEqual([Date.parse(agreed.updated_at)]);
  expect(phone.marked).toEqual({ a: 'uploaded', b: 'uploaded' });
});

test.each([
  ['refused', { status: 'denied', policy_version: null, updated_at: '2026-12-01T00:00:00Z' }],
  ['agreed to an older version', { ...agreed, policy_version: 0 }],
])('sends nothing when the user %s', async (_, consent) => {
  answer({ 'GET me/recording-consent': consent });

  await sync();
  expect(requestsTo('POST recordings')).toHaveLength(0);
  expect(phone.decisions).toEqual([null]);
});

test('keeps a recording for later when the connection is lost', async () => {
  answer({ 'POST recordings': offline });

  await expect(sync()).rejects.toBeInstanceOf(ConnectionError);
  expect(phone.marked).toEqual({});
});

test('does not send a refused recording again, and goes on with the next', async () => {
  answer({ 'POST recordings': ({ body }: { body: { id: string } }) => body.id === 'a' ? failure(422)({} as never) : {} });

  await sync();
  expect(phone.marked).toEqual({ a: 'stopped', b: 'uploaded' });
});

test('stops when consent was withdrawn on another phone', async () => {
  answer({ 'POST recordings': failure(403, 'consent_required') });

  await sync();
  expect(requestsTo('POST recordings')).toHaveLength(1);
  expect(phone.decisions.at(-1)).toBeNull();
  expect(phone.marked).toEqual({});
});

test('finishes a deletion that the server does not know, and still sends it when uploads fail', async () => {
  phone.deletions = ['gone'];
  answer({ 'POST recordings': offline, 'DELETE recordings/gone': failure(404) });

  await expect(sync()).rejects.toBeInstanceOf(ConnectionError);
  expect(phone.deletions).toEqual([]);
});

test('sends only what the server accepts', () => {
  const upload = toUpload(recording('a'), [
    fix({ seconds: 0, speed: 250 }),
    fix({ seconds: 1, accuracy: null }),
    fix({ seconds: 2, accuracy: 20_000 }),
    fix({ seconds: 3, speed: null }),
  ]);

  expect(upload).toMatchObject({ started_at: '2026-12-23T00:00:00.000Z', ended_at: '2026-12-23T00:10:00.000Z', active_seconds: 540 });
  expect(upload.points.map(({ recorded_at, speed_mps }) => [recorded_at, speed_mps])).toEqual([
    ['2026-12-23T00:00:00.000Z', 100],
    ['2026-12-23T00:00:03.000Z', null],
  ]);
});

test('thins out a recording of several hours evenly', () => {
  const points = Array.from({ length: 25_000 }, (_, index) => fix({ seconds: index }));
  const sent = toUpload(recording('a'), points).points;

  expect(sent.length).toBeLessThanOrEqual(10_000);
  expect(Date.parse(sent[1].recorded_at) - Date.parse(sent[0].recorded_at)).toBe(3_000);
});
