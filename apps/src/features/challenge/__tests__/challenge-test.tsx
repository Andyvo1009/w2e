import { fireEvent, screen } from '@testing-library/react-native';

import { answer, offline, requestsTo, silent } from '@/testing/fake-api';
import { renderSignedIn } from '@/testing/screen';

import { ChallengeDetail } from '../challenge-detail';
import { ChallengeRow } from '../challenge-row';
import type { Challenge } from '../dto';

const challenge: Challenge = {
  id: 'challenge-1',
  title: 'Tuần đi bộ',
  status: 'active',
  first_day: '2026-12-21',
  last_day: '2026-12-27',
  target_steps: 50_000,
  steps: 32_500,
  reached: false,
  reward_points: 200,
  reward_credited: false,
};
const consent = { status: 'granted', policy_version: 1, updated_at: '2026-12-01T00:00:00Z' };

function show(changes: Partial<Challenge>) {
  answer({ 'GET challenge': { challenge: { ...challenge, ...changes } } });
  return renderSignedIn(ChallengeDetail);
}

beforeEach(() => answer({ 'GET me/health-consent': consent }));

test('shows the progress with one request', async () => {
  await show({});

  expect(await screen.findByText('32.500')).toBeOnTheScreen();
  expect(screen.getByText('Từ 21/12 đến hết 27/12')).toBeOnTheScreen();
  expect(screen.getByText('Còn 17.500 bước để đạt mục tiêu.')).toBeOnTheScreen();
  expect(screen.getByText('Thưởng 200 điểm khi đạt mục tiêu.')).toBeOnTheScreen();
  expect(requestsTo('GET challenge')).toHaveLength(1);
});

test('an upcoming challenge has no progress yet', async () => {
  await show({ status: 'upcoming', steps: 0, reward_points: null });

  expect(await screen.findByText('Mục tiêu là 50.000 bước trong thời gian thử thách.')).toBeOnTheScreen();
  expect(screen.queryByRole('progressbar')).toBeNull();
  expect(screen.queryByText(/điểm/)).toBeNull();
});

test.each([
  [{ reached: true, reward_credited: true, steps: 51_000 }, 'Bạn đã đạt mục tiêu của thử thách.', 'Đã cộng 200 điểm thưởng vào ví.'],
  [{ reached: true, steps: 51_000 }, 'Bạn đã đạt mục tiêu của thử thách.', 'Bạn được thưởng 200 điểm. Điểm chưa được cộng vào ví.'],
  [{ reached: false }, 'Bạn chưa đạt mục tiêu lần này.', null],
])('a finished challenge says how it went: %p', async (changes, result, reward) => {
  await show({ status: 'finished', ...changes });

  expect(await screen.findByText(result)).toBeOnTheScreen();
  if (reward) expect(screen.getByText(reward)).toBeOnTheScreen();
  else expect(screen.queryByText(/200 điểm/)).toBeNull();
});

test('says when there is no challenge', async () => {
  answer({ 'GET challenge': { challenge: null } });
  await renderSignedIn(ChallengeDetail);

  expect(await screen.findByText('Chưa có thử thách nào')).toBeOnTheScreen();
});

test('shows that it is loading', async () => {
  answer({ 'GET challenge': silent });
  await renderSignedIn(ChallengeDetail);

  expect(await screen.findByLabelText('Đang tải thử thách')).toBeOnTheScreen();
});

test('recovers from a lost connection', async () => {
  answer({ 'GET challenge': offline });
  await renderSignedIn(ChallengeDetail);
  expect(await screen.findByText('Chưa thể tải thử thách')).toBeOnTheScreen();

  answer({ 'GET challenge': { challenge } });
  await fireEvent.press(screen.getByText('Thử lại'));
  expect(await screen.findByText('32.500')).toBeOnTheScreen();
});

test.each([
  [{}, 'Thử thách, Tuần đi bộ, 65%'],
  [{ status: 'upcoming' as const }, 'Thử thách, Tuần đi bộ, Từ 21/12'],
  [{ reached: true }, 'Thử thách, Tuần đi bộ, Đã đạt'],
  [{ status: 'finished' as const }, 'Thử thách, Tuần đi bộ, Đã kết thúc'],
])('the row on Hôm nay sums it up: %p', async (changes, label) => {
  await renderSignedIn(() => (
    <ChallengeRow state={{ status: 'ready', data: { challenge: { ...challenge, ...changes } }, stale: false }} />
  ));

  expect(await screen.findByLabelText(label)).toBeOnTheScreen();
});
