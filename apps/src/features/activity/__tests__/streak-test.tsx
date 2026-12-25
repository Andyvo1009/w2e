import { screen } from '@testing-library/react-native';
import { useFocusEffect } from 'expo-router';

import { answer, requestsTo } from '@/testing/fake-api';
import { renderSignedIn } from '@/testing/screen';

import { StreakDetail } from '../streak-detail';

jest.mock('expo-router', () => {
  const actual = jest.requireActual('expo-router');
  return { ...actual, useFocusEffect: jest.fn(actual.useFocusEffect) };
});

const streak = {
  current_streak: 6,
  longest_streak: 9,
  today_done: false,
  days: [{ date: '2026-12-26', steps: 2_350, goal: 6_000, reached: false }],
};
const consent = { status: 'granted', policy_version: 1, updated_at: '2026-12-01T00:00:00Z' };

beforeEach(() => answer({ 'GET streak': streak, 'GET me/health-consent': consent }));

test('shows the streak with one request', async () => {
  await renderSignedIn(StreakDetail);

  expect(await screen.findByText('6 ngày')).toBeOnTheScreen();
  expect(screen.getByText('Còn 3.650 bước hôm nay để nối dài chuỗi.')).toBeOnTheScreen();
  expect(requestsTo('GET streak')).toHaveLength(1);
});

test('loads although the router reports no focus, as after signing in', async () => {
  jest.mocked(useFocusEffect).mockImplementation(() => undefined);
  await renderSignedIn(StreakDetail);

  expect(await screen.findByText('6 ngày')).toBeOnTheScreen();
});
