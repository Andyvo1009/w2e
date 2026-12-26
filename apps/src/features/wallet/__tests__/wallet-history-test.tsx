import { act, fireEvent, screen } from '@testing-library/react-native';

import { answer, failure, type FakeRequest, offline, silent } from '@/testing/fake-api';
import { renderSignedIn } from '@/testing/screen';

import type { WalletTransaction } from '../dto';
import { notifyWalletChanged } from '../wallet-changes';
import { WalletHistory } from '../wallet-history';

const award: WalletTransaction = {
  id: 'award-1',
  kind: 'credit',
  reason: 'daily_award',
  status: 'completed',
  amount: 120,
  balance_after: 1_500,
  day: '2026-12-22',
  // Already 23/12 in Vietnam.
  created_at: '2026-12-22T17:30:00Z',
};

const wallet = { balance: 1_500, earning_on_hold: false, held_points: 0 };
const render = () => renderSignedIn(WalletHistory, ['wallet/my-vouchers']);

beforeEach(() => {
  answer({
    'GET wallet': wallet,
    'GET wallet/transactions': { transactions: [award], next_cursor: null },
    'GET dashboard': { points: 80 },
  });
});

test('shows the balance and the latest transactions', async () => {
  await render();

  expect(await screen.findByText('1.500')).toBeOnTheScreen();
  expect(screen.getByText('+80 điểm')).toBeOnTheScreen();
  expect(screen.getByLabelText('Đi bộ ngày 22/12, Cộng 120 điểm, 23/12, 00:30, Số dư 1.500 điểm')).toBeOnTheScreen();
});

test('names a challenge reward', async () => {
  answer({ 'GET wallet/transactions': { transactions: [{ ...award, reason: 'challenge', day: null }], next_cursor: null } });
  await render();

  expect(await screen.findByText('Thưởng thử thách')).toBeOnTheScreen();
});

test('shows that it is loading', async () => {
  answer({ 'GET wallet': silent });
  await render();

  expect(await screen.findByLabelText('Đang tải ví điểm')).toBeOnTheScreen();
});

test('explains an empty wallet', async () => {
  answer({ 'GET wallet': { ...wallet, balance: 0 }, 'GET wallet/transactions': { transactions: [], next_cursor: null } });
  await render();

  expect(await screen.findByText('Chưa có giao dịch nào')).toBeOnTheScreen();
});

test('recovers from a lost connection, with the vouchers still in reach', async () => {
  answer({ 'GET wallet': offline });
  await render();
  expect(await screen.findByText('Chưa thể tải ví điểm')).toBeOnTheScreen();
  expect(screen.getByText('Voucher của tôi')).toBeOnTheScreen();

  answer({ 'GET wallet': wallet });
  await fireEvent.press(screen.getByText('Thử lại'));
  expect(await screen.findByText('1.500')).toBeOnTheScreen();
});

test('keeps the last balance when a refresh fails', async () => {
  await render();
  await screen.findByText('1.500');

  answer({ 'GET wallet': failure(503) });
  await act(async () => notifyWalletChanged());
  expect(await screen.findByText('Chưa thể cập nhật ví điểm')).toBeOnTheScreen();
  expect(screen.getByText('1.500')).toBeOnTheScreen();
});

test('does not show points on hold as earned', async () => {
  answer({ 'GET wallet': { ...wallet, earning_on_hold: true, held_points: 80 } });
  await render();

  expect(await screen.findByText('1.500')).toBeOnTheScreen();
  expect(screen.queryByText('+80 điểm')).not.toBeOnTheScreen();
});

test('says that points are under review, without a reason', async () => {
  answer({ 'GET wallet': { ...wallet, earning_on_hold: true, held_points: 80 } });
  await render();

  expect(await screen.findByText('80 điểm đang được xem xét')).toBeOnTheScreen();
  expect(screen.queryByText(/không được cộng/)).not.toBeOnTheScreen();
});

test('says when reviewed points were not added', async () => {
  answer({ 'GET wallet': { ...wallet, rejected_points: 1_070 } });
  await render();

  expect(await screen.findByText('1.070 điểm không được cộng')).toBeOnTheScreen();
  expect(screen.getByText('+80 điểm')).toBeOnTheScreen();
  expect(screen.queryByText(/đang được xem xét/)).not.toBeOnTheScreen();
});

test('loads older transactions, and can try again when that fails', async () => {
  const older = { ...award, id: 'award-0', amount: 45, day: '2026-12-21' };
  const pages = ({ query }: FakeRequest) => query.cursor ? { transactions: [older], next_cursor: null } : { transactions: [award], next_cursor: 'older' };
  answer({ 'GET wallet/transactions': (request: FakeRequest) => request.query.cursor ? offline(request) : pages(request) });
  await render();
  await fireEvent.press(await screen.findByText('Xem thêm'));
  expect(await screen.findByText('Chưa thể tải thêm giao dịch.')).toBeOnTheScreen();

  answer({ 'GET wallet/transactions': pages });
  await fireEvent.press(screen.getByText('Thử lại'));
  expect(await screen.findByText('+45 điểm')).toBeOnTheScreen();
  expect(screen.getByText('+120 điểm')).toBeOnTheScreen();
});
