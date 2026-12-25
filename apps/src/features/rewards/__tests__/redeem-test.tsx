import { act, fireEvent, screen } from '@testing-library/react-native';
import { router } from 'expo-router';

import { notifyWalletChanged } from '@/features/wallet/wallet-changes';
import { answer, failure, offline, requestsTo, silent } from '@/testing/fake-api';
import { renderSignedIn } from '@/testing/screen';

import type { RedemptionRequest, Voucher } from '../dto';
import { VoucherDetail } from '../voucher-detail';

const voucher: Voucher = {
  id: 'coffee',
  partner: 'Quán Mẫu',
  title: 'Giảm 30.000đ',
  description: '',
  category: 'coffee',
  points_price: 1_000,
  terms: 'Dùng một lần.',
  valid_days: 30,
  image_url: null,
  ends_at: null,
  available: true,
  limit_per_user: null,
  redeemed_count: 0,
  unlock: null,
};

// Unconfirmed redemptions outlive the screen, so each test redeems another voucher.
let id: string;
let count = 0;
const Detail = () => <VoucherDetail id={id} onBack={() => undefined} onRedeemed={(redemption) => router.push({ pathname: '/wallet/my-vouchers/[id]', params: { id: redemption } })} />;
const render = () => renderSignedIn(Detail, ['wallet/my-vouchers/[id]']);

function answerVoucher(changes: Partial<Voucher> = {}, balance = 1_500) {
  answer({
    [`GET vouchers/${id}`]: { ...voucher, id, ...changes },
    'GET wallet': { balance, earning_on_hold: false, held_points: 0 },
  });
}

const sent = () => requestsTo('POST redemptions').map(({ body }) => body as RedemptionRequest);

async function redeem() {
  await fireEvent.press(await screen.findByText('Đổi ưu đãi'));
  await fireEvent.press(await screen.findByText('Xác nhận đổi'));
}

beforeEach(() => {
  id = `voucher-${++count}`;
  answerVoucher();
});

test('redeems only after the user confirms, at the price they saw', async () => {
  answer({ 'POST redemptions': { id: 'redemption-1' } });
  await render();

  await fireEvent.press(await screen.findByText('Đổi ưu đãi'));
  expect(await screen.findByText('500 điểm')).toBeOnTheScreen(); // what is left afterwards
  expect(sent()).toHaveLength(0);

  await fireEvent.press(screen.getByText('Xác nhận đổi'));
  expect(sent()).toEqual([{ voucher_id: id, points_price: 1_000, idempotency_key: expect.stringMatching(/^[0-9a-f-]{36}$/) }]);
  expect(screen).toHavePathname('/wallet/my-vouchers/redemption-1');
});

test('repeats a redemption with a lost answer unchanged', async () => {
  answer({ 'POST redemptions': offline });
  await render();
  await redeem();

  expect(await screen.findByText('Chưa xác nhận được kết quả đổi ưu đãi. Hãy thử lại, bạn sẽ không bị trừ điểm hai lần.')).toBeOnTheScreen();
  // A new redemption cannot be started while this one is open.
  expect(screen.queryByText('Đổi ưu đãi')).not.toBeOnTheScreen();

  answer({ 'POST redemptions': { id: 'redemption-2' } });
  await fireEvent.press(screen.getByText('Thử lại'));
  expect(sent()).toHaveLength(2);
  expect(sent()[1]).toEqual(sent()[0]);
  expect(screen).toHavePathname('/wallet/my-vouchers/redemption-2');
});

test('keeps the same redemption after a server error and a rate limit', async () => {
  answer({ 'POST redemptions': failure(500) });
  await render();
  await redeem();
  answer({ 'POST redemptions': failure(429) });
  await fireEvent.press(await screen.findByText('Thử lại'));
  expect(await screen.findByText('Bạn thao tác quá nhanh. Hãy đợi một phút rồi thử lại.')).toBeOnTheScreen();
  await fireEvent.press(screen.getByText('Thử lại'));

  expect(sent()).toHaveLength(3);
  expect(new Set(sent().map((request) => request.idempotency_key)).size).toBe(1);
});

test('keeps an unconfirmed redemption when the user leaves the voucher and comes back', async () => {
  answer({ 'POST redemptions': offline });
  await render();
  await redeem();
  await screen.findByText('Thử lại');
  await screen.unmount();

  // The first request went through, so the points and the last code are gone.
  answerVoucher({ available: false }, 500);
  answer({ 'POST redemptions': { id: 'redemption-3' } });
  await render();
  await fireEvent.press(await screen.findByText('Thử lại'));

  expect(sent()).toHaveLength(2);
  expect(sent()[1]).toEqual(sent()[0]);
  expect(screen).toHavePathname('/wallet/my-vouchers/redemption-3');
});

test('sends one request while waiting for the answer', async () => {
  answer({ 'POST redemptions': silent });
  await render();
  await redeem();

  await fireEvent.press(await screen.findByLabelText('Đang đổi…'));
  expect(screen.getByLabelText('Đang đổi…')).toBeDisabled();
  expect(sent()).toHaveLength(1);
});

test('shows a changed price, and confirms again with a new key', async () => {
  answer({ 'POST redemptions': failure(409, 'price_changed') });
  await render();
  await screen.findByText('Đổi ưu đãi');
  answerVoucher({ points_price: 1_200 });
  await redeem();
  expect(await screen.findByText('Điểm cần đổi vừa thay đổi. Hãy xem lại trước khi đổi. Bạn chưa bị trừ điểm.')).toBeOnTheScreen();
  expect(await screen.findByText('1.200 điểm')).toBeOnTheScreen();

  await redeem();
  expect(sent().map((request) => request.points_price)).toEqual([1_000, 1_200]);
  expect(sent()[1].idempotency_key).not.toBe(sent()[0].idempotency_key);
});

test.each([
  ['sold_out', 'Ưu đãi vừa hết mã. Bạn chưa bị trừ điểm.'],
  ['insufficient_points', 'Bạn chưa đủ điểm để đổi ưu đãi này. Bạn chưa bị trừ điểm.'],
  ['redemption_limit_reached', 'Bạn đã đổi hết số lần cho phép của ưu đãi này. Bạn chưa bị trừ điểm.'],
  ['steps_required', 'Bạn chưa đi đủ số bước để mở khóa ưu đãi này. Bạn chưa bị trừ điểm.'],
  ['something_new', 'Chưa thể đổi ưu đãi. Bạn chưa bị trừ điểm.'],
])('explains the refusal %s', async (code, text) => {
  answer({ 'POST redemptions': failure(409, code) });
  await render();
  await redeem();

  expect(await screen.findByText(text)).toBeOnTheScreen();
});

test('offers no redemption without enough points, codes or tries', async () => {
  answerVoucher({}, 400);
  await render();
  expect(await screen.findByText('Bạn có 400 điểm, còn thiếu 600 điểm')).toBeOnTheScreen();
  expect(screen.getByText('Chọn làm mục tiêu')).toBeOnTheScreen();
  expect(screen.queryByText('Đổi ưu đãi')).not.toBeOnTheScreen();
  await screen.unmount();

  answerVoucher({ available: false });
  await render();
  expect(await screen.findByLabelText('Tạm hết mã')).toBeDisabled();
  await screen.unmount();

  answerVoucher({ limit_per_user: 1, redeemed_count: 1 });
  await render();
  expect(await screen.findByLabelText('Đã hết lượt đổi')).toBeDisabled();
});

test('stays locked until a step sync brings enough steps', async () => {
  const unlock = { required_steps: 5_000, steps: 2_000, first_day: '2026-12-20' };
  answerVoucher({ unlock });
  await render();
  expect(await screen.findByText('Bạn đã đi 2.000 bước từ ngày 20/12/2026, còn thiếu 3.000 bước')).toBeOnTheScreen();
  expect(screen.getByText('Đi thêm 3.000 bước để mở khóa. Khi đổi, bạn vẫn cần 1.000 điểm.')).toBeOnTheScreen();
  expect(screen.getByLabelText('Chưa mở khóa')).toBeDisabled();
  expect(screen.queryByText('Đổi ưu đãi')).not.toBeOnTheScreen();

  answerVoucher({ unlock: { ...unlock, steps: 5_000 } });
  await act(async () => notifyWalletChanged());
  expect(await screen.findByText('Đổi ưu đãi')).toBeEnabled();
  expect(screen.getByText('Bạn đã đi đủ 5.000 bước để mở khóa')).toBeOnTheScreen();
});

test('tells a voucher that ended apart from a lost connection', async () => {
  answer({ [`GET vouchers/${id}`]: failure(404) });
  await render();
  expect(await screen.findByText('Ưu đãi không còn hiệu lực')).toBeOnTheScreen();
  await screen.unmount();

  answer({ [`GET vouchers/${id}`]: offline });
  await render();
  expect(await screen.findByText('Chưa thể tải ưu đãi')).toBeOnTheScreen();
  answerVoucher();
  await fireEvent.press(screen.getByText('Thử lại'));
  expect(await screen.findByText('Giảm 30.000đ')).toBeOnTheScreen();
});
