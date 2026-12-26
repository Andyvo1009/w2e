import { act, fireEvent, renderHook, screen } from '@testing-library/react-native';

import TodayScreen from '@/app/(signed-in)/index';
import { reopenApp } from '@/testing/app-state';
import { notifyStepSharingStopped } from '@/features/auth/step-sharing-changes';
import { answer, failure, type FakeRequest, offline, requestsTo, silent } from '@/testing/fake-api';
import { storage } from '@/testing/fake-storage';
import { renderSignedIn } from '@/testing/screen';

import type { StepSyncRequest } from '../dto';
import { readToday, saveToday } from '../today-store';
import { useForgetToday } from '../use-forget-today';

jest.mock('expo-sqlite/kv-store', () => {
  const { keyValueStore, storage: values } = jest.requireActual('@/testing/fake-storage');
  return {
    __esModule: true,
    default: {
      ...keyValueStore,
      getItemSync: (key: string) => values.get(key) ?? null,
      setItemSync: (key: string, value: string) => { values.set(key, value); },
      removeItemSync: (key: string) => { values.delete(key); },
    },
  };
});

// Stands in for Apple Health. Steps per day in Vietnam, and the part that was typed in by hand.
const mockHealth = { available: true, asked: true, steps: {} as Record<string, number>, manual: {} as Record<string, number> };
jest.mock('@kingstinct/react-native-healthkit', () => ({
  AuthorizationRequestStatus: { shouldRequest: 1, unnecessary: 2 },
  isHealthDataAvailable: () => mockHealth.available,
  getRequestStatusForAuthorization: async () => mockHealth.asked ? 2 : 1,
  requestAuthorization: async () => { mockHealth.asked = true; },
  queryStatisticsCollectionForQuantity: async (...[, , , , { filter }]: [string, string[], Date, object, { filter: { metadata?: object } }]) => (
    Object.entries(filter.metadata ? mockHealth.manual : mockHealth.steps).map(([day, quantity]) => (
      { startDate: new Date(`${day}T00:00:00+07:00`), sumQuantity: { quantity } }
    ))
  ),
}));

const granted = { status: 'granted', policy_version: 1, updated_at: '2026-12-01T00:00:00Z' };
const wallet = { balance: 1_500, earning_on_hold: false, held_points: 0 };
const noDay = { date: '2026-12-23', steps: null, points: null, synced_at: null };

// Saves what the phone sent, like the API does.
const save = ({ body }: FakeRequest) => ({
  days: (body as StepSyncRequest).days.map(({ date, steps }) => ({ date, steps, points: 50, synced_at: '2026-12-23T03:00:00Z' })),
});

const render = () => renderSignedIn(TodayScreen, ['account', 'record']);

beforeEach(() => {
  Object.assign(mockHealth, { available: true, asked: true, steps: { '2026-12-23': 6_000, '2026-12-22': 9_000 }, manual: { '2026-12-23': 400 } });
  answer({ 'GET me/health-consent': granted, 'POST health/sync': save, 'GET wallet': wallet, 'GET dashboard': noDay });
});

test('syncs the steps on the phone and shows today', async () => {
  await render();

  expect(await screen.findByText('6.000')).toBeOnTheScreen();
  expect(screen.getByText('Còn 2.000 bước')).toBeOnTheScreen();
  expect(screen.getByText('Đồng bộ lúc 10:00 từ Apple Health')).toBeOnTheScreen();
  expect(screen.getByText('1.500')).toBeOnTheScreen();
  expect(requestsTo('POST health/sync')).toHaveLength(1);
  expect(requestsTo('POST health/sync')[0].body).toEqual({
    source: 'healthkit',
    device_id: expect.any(String),
    days: [
      { date: '2026-12-23', steps: 6_000, manual_steps: 400, observed_at: expect.any(String) },
      { date: '2026-12-22', steps: 9_000, manual_steps: 0, observed_at: expect.any(String) },
    ],
  });
});

test('shows that it is loading', async () => {
  answer({ 'GET me/health-consent': silent });
  await render();

  expect(await screen.findByLabelText('Đang tải hoạt động hôm nay')).toBeOnTheScreen();
});

test('reads no steps before the user agreed to share them', async () => {
  answer({ 'GET me/health-consent': { status: 'not_set', policy_version: null, updated_at: null } });
  await render();

  expect(await screen.findByText('Bạn chưa cho phép chia sẻ số bước')).toBeOnTheScreen();
  expect(requestsTo('POST health/sync')).toHaveLength(0);
  await fireEvent.press(screen.getByText('Xem lựa chọn chia sẻ'));
  expect(screen).toHavePathnameWithParams('/account?sheet=steps');
});

test('asks for access to the steps, and syncs once it is given', async () => {
  mockHealth.asked = false;
  await render();

  await fireEvent.press(await screen.findByText('Kết nối dữ liệu sức khỏe'));
  expect(await screen.findByText('6.000')).toBeOnTheScreen();
});

test('explains a day without steps', async () => {
  mockHealth.steps = {};
  await render();

  expect(await screen.findByText('Chưa có số bước hôm nay')).toBeOnTheScreen();
  // Sending 0 would replace a real total from an earlier sync.
  expect(requestsTo('POST health/sync')).toHaveLength(0);
  expect(screen.getByText('Đồng bộ ngay')).toBeOnTheScreen();
});

test('says when another account already used the steps', async () => {
  answer({ 'POST health/sync': { days: [], rejected: [{ date: '2026-12-23', reason: 'counted_for_other_account' }] } });
  await render();

  expect(await screen.findByText('Số bước hôm nay đã được tính cho tài khoản khác')).toBeOnTheScreen();
});

test('recovers from a lost connection', async () => {
  answer({ 'GET me/health-consent': offline });
  await render();
  expect(await screen.findByText('Chưa thể tải hoạt động hôm nay')).toBeOnTheScreen();

  answer({ 'GET me/health-consent': granted });
  await fireEvent.press(screen.getByText('Thử lại'));
  expect(await screen.findByText('6.000')).toBeOnTheScreen();
});

test('keeps the last result when a later sync fails', async () => {
  await render();
  await screen.findByText('6.000');

  answer({ 'POST health/sync': failure(503) });
  await reopenApp();
  expect(screen.getByText(/^Chưa thể cập nhật\. Đang hiển thị dữ liệu lúc 10:00/)).toBeOnTheScreen();
  expect(screen.getByText('6.000')).toBeOnTheScreen();
});

test('shows the steps when only the wallet fails', async () => {
  answer({ 'GET wallet': failure(500) });
  await render();

  expect(await screen.findByText('6.000')).toBeOnTheScreen();
  expect(screen.queryByText('điểm trong ví')).not.toBeOnTheScreen();
});

test('shows how much of the way to the goal is done', async () => {
  await render();
  await screen.findByText('6.000');

  expect(screen.getByLabelText('Tiến độ mục tiêu hôm nay')).toHaveAccessibilityValue({ min: 0, max: 100, now: 75 });
  expect(screen.getByText('Mỗi dấu giày là 400 bước')).toBeOnTheScreen();
});

test('shows the steps while the wallet still loads', async () => {
  answer({ 'GET wallet': silent });
  await render();

  expect(await screen.findByText('6.000')).toBeOnTheScreen();
  expect(screen.getByText('điểm trong ví')).toBeOnTheScreen();
  // They could be on hold, which only the wallet says.
  expect(screen.queryByText('50')).not.toBeOnTheScreen();
  expect(readToday('user-1')).toBeNull();
});

describe('the last result of today', () => {
  const activity = { steps: 4_200, syncedAt: new Date('2026-12-23T02:00:00Z'), source: 'Apple Health', pointsEarned: 42, balance: 1_442, held: null };

  test('is shown until the sync brings a new one', async () => {
    saveToday('user-1', activity);
    answer({ 'GET me/health-consent': silent });
    await render();

    expect(await screen.findByText('4.200')).toBeOnTheScreen();
    expect(screen.getByText('1.442')).toBeOnTheScreen();
    expect(screen.getByText('Đồng bộ lúc 09:00 từ Apple Health')).toBeOnTheScreen();
  });

  test('is replaced and saved by the sync', async () => {
    saveToday('user-1', activity);
    await render();

    expect(await screen.findByText('1.500')).toBeOnTheScreen();
    expect(screen.getByText('6.000')).toBeOnTheScreen();
    expect(readToday('user-1')).toMatchObject({ steps: 6_000, balance: 1_500 });
  });

  test('stays when the first sync fails', async () => {
    saveToday('user-1', activity);
    answer({ 'GET me/health-consent': offline });
    await render();

    expect(await screen.findByText(/^Chưa thể cập nhật\. Đang hiển thị dữ liệu lúc 09:00/)).toBeOnTheScreen();
    expect(screen.getByText('4.200')).toBeOnTheScreen();
  });

  test('is not shown on another day or to another user', () => {
    saveToday('user-1', { ...activity, syncedAt: new Date('2026-12-22T16:59:00Z') });
    expect(readToday('user-1')).toBeNull();
    saveToday('user-2', activity);
    expect(readToday('user-1')).toBeNull();
    storage.set('today', '{');
    expect(readToday('user-1')).toBeNull();
  });

  test('is deleted once nobody is signed in', async () => {
    saveToday('user-1', activity);
    const { rerender } = await renderHook(({ signedOut }: { signedOut: boolean }) => useForgetToday(signedOut), { initialProps: { signedOut: false } });
    expect(readToday('user-1')).not.toBeNull();

    await rerender({ signedOut: true });
    expect(readToday('user-1')).toBeNull();
  });

  test('is deleted when the user stops sharing steps', async () => {
    await render();
    await screen.findByText('1.500');
    expect(readToday('user-1')).not.toBeNull();

    await act(async () => notifyStepSharingStopped());
    expect(screen.getByText('Bạn chưa cho phép chia sẻ số bước')).toBeOnTheScreen();
    expect(readToday('user-1')).toBeNull();
  });
});
