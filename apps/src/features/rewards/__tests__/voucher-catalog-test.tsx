import { fireEvent, screen } from '@testing-library/react-native';

import { reopenApp } from '@/testing/app-state';
import { answer, failure, type FakeRequest, offline, requestsTo, silent } from '@/testing/fake-api';
import { renderSignedIn } from '@/testing/screen';

import { VoucherCatalog } from '../voucher-catalog';

const voucher = (id: string, category = 'coffee', available = true) => ({
  id, partner: 'Quán Mẫu', title: `Voucher ${id}`, category, points_price: 1_000, image_url: null, available,
});
const page = { vouchers: [voucher('a'), voucher('b', 'food', false)], next_cursor: null };
const render = () => renderSignedIn(VoucherCatalog, ['explore/[id]']);

beforeEach(() => answer({ 'GET vouchers': page, 'GET wallet': { balance: 1_500 } }));

test('lists the vouchers and opens one', async () => {
  await render();

  expect(await screen.findByText('1.500 điểm')).toBeOnTheScreen();
  expect(screen.getByText('Tạm hết mã')).toBeOnTheScreen();
  await fireEvent.press(screen.getByText('Voucher b'));
  expect(screen).toHavePathname('/explore/b');
});

test('says how far a locked voucher is from opening', async () => {
  const unlock = { required_steps: 5_000, steps: 2_000, first_day: '2026-12-20' };
  answer({ 'GET vouchers': { vouchers: [{ ...voucher('a'), unlock }, { ...voucher('b'), unlock: { ...unlock, steps: 9_000 } }], next_cursor: null } });
  await render();

  expect(await screen.findAllByText('Còn 3.000 bước')).toHaveLength(1);
});

test('shows that it is loading', async () => {
  answer({ 'GET vouchers': silent });
  await render();

  expect(await screen.findByLabelText('Đang tải ưu đãi')).toBeOnTheScreen();
});

test('says when there are no vouchers, also in one category', async () => {
  answer({ 'GET vouchers': ({ query }: FakeRequest) => query.category === 'food' ? { vouchers: [], next_cursor: null } : page });
  await render();
  await screen.findByText('Voucher a');

  await fireEvent.press(screen.getByText('Ăn uống'));
  expect(await screen.findByText('Chưa có ưu đãi trong mục này')).toBeOnTheScreen();
  expect(screen.queryByText('Voucher a')).not.toBeOnTheScreen();
});

test('recovers from a lost connection', async () => {
  answer({ 'GET vouchers': offline });
  await render();
  expect(await screen.findByText('Chưa thể tải ưu đãi')).toBeOnTheScreen();

  answer({ 'GET vouchers': page });
  await fireEvent.press(screen.getByText('Thử lại'));
  expect(await screen.findByText('Voucher a')).toBeOnTheScreen();
});

test('keeps the vouchers on screen when a refresh fails', async () => {
  await render();
  await screen.findByText('Voucher a');

  answer({ 'GET vouchers': failure(503) });
  await reopenApp();
  expect(await screen.findByText('Chưa thể cập nhật ưu đãi. Kéo xuống để thử lại.')).toBeOnTheScreen();
  expect(screen.getByText('Voucher a')).toBeOnTheScreen();
});

test('shows the vouchers without the balance', async () => {
  answer({ 'GET wallet': failure(500) });
  await render();

  expect(await screen.findByText('Voucher a')).toBeOnTheScreen();
});

test('loads the next page, and can try again when that fails', async () => {
  const more = ({ query }: FakeRequest) => query.cursor ? { vouchers: [voucher('c')], next_cursor: null } : { ...page, next_cursor: 'next' };
  answer({ 'GET vouchers': (request: FakeRequest) => request.query.cursor ? offline(request) : more(request) });
  await render();
  await screen.findByText('Voucher a');
  await fireEvent(screen.getByText('Voucher a'), 'endReached');
  const retry = await screen.findByText('Chưa tải được thêm. Thử lại');

  answer({ 'GET vouchers': more });
  await fireEvent.press(retry);
  expect(await screen.findByText('Voucher c')).toBeOnTheScreen();
  expect(requestsTo('GET vouchers').at(-1)?.query).toEqual({ limit: '20', cursor: 'next' });
});
