import { screen, waitFor } from '@testing-library/react';
import { expect, test, vi } from 'vitest';

import { fakeAPI, open } from '../../test-api';

const offline = () => Promise.reject(new TypeError('Failed to fetch'));
const emptyCampaigns = { body: { campaigns: [], next_page: null } };

test('someone who is not signed in goes to the sign-in page', async () => {
  fakeAPI({ 'GET /me': { status: 401, body: { code: 'invalid_session' } } });
  const { leaveTo } = open('/admin/campaigns');
  await waitFor(() => expect(leaveTo).toHaveBeenCalledWith('/admin/login'));
});

test('losing operator access says so', async () => {
  fakeAPI({ 'GET /me': { status: 403, body: { code: 'forbidden' } } });
  const { leaveTo } = open('/admin/users');
  await waitFor(() => expect(leaveTo).toHaveBeenCalledWith('/admin/login?notice=forbidden'));
});

test('a session that expires takes the data off the screen', async () => {
  const api = fakeAPI({ 'GET /partners': { body: { partners: [{ id: 'p1', name: 'Quán Mẫu', campaigns: 0 }] } } });
  const { leaveTo, user, container } = open('/admin/partners');
  await screen.findByDisplayValue('Quán Mẫu');
  api.answers['PUT /partners/p1'] = { status: 401, body: { code: 'invalid_session' } };
  await user.click(screen.getByRole('button', { name: 'Đổi tên' }));
  await waitFor(() => expect(leaveTo).toHaveBeenCalledWith('/admin/login?notice=expired'));
  expect(container.textContent).toBe('');
});

test('signing out clears the page and stores nothing', async () => {
  const setItem = vi.spyOn(Storage.prototype, 'setItem');
  const api = fakeAPI({ 'GET /campaigns?page=1': emptyCampaigns, 'POST /logout': {} });
  const { leaveTo, user, container } = open('/admin/campaigns');
  await user.click(await screen.findByRole('button', { name: 'Đăng xuất' }));
  await waitFor(() => expect(leaveTo).toHaveBeenCalledWith('/admin/login'));
  expect(api.count('POST /logout')).toBe(1);
  expect(container.textContent).toBe('');
  expect(setItem).not.toHaveBeenCalled();
});

test('a sign-out that fails keeps the operator signed in and says so', async () => {
  fakeAPI({ 'GET /campaigns?page=1': emptyCampaigns, 'POST /logout': offline });
  const { leaveTo, user } = open('/admin/campaigns');
  await user.click(await screen.findByRole('button', { name: 'Đăng xuất' }));
  expect((await screen.findByRole('alert')).textContent).toBe('Chưa đăng xuất được. Hãy thử lại.');
  expect(leaveTo).not.toHaveBeenCalled();
});

test('password sign-in explains a refusal, then opens the campaigns', async () => {
  const api = fakeAPI({
    'GET /login': { body: { google_client_id: null } },
    'POST /login': { status: 401, body: { code: 'invalid_credentials' } },
  });
  const { leaveTo, user } = open('/admin/login?notice=expired');
  expect(screen.getByText('Phiên đăng nhập đã hết hạn. Hãy đăng nhập lại.')).toBeTruthy();
  await user.type(screen.getByLabelText('Email'), 'ops@example.com');
  await user.type(screen.getByLabelText('Mật khẩu'), 'a long password');
  const messages = {
    invalid_credentials: 'Email hoặc mật khẩu không đúng.',
    forbidden: 'Tài khoản này không có quyền vận hành.',
    retry_later: 'Bạn đã thử quá nhiều lần. Hãy đợi 15 phút rồi thử lại.',
    password_unavailable: 'Hệ thống đang bận. Hãy thử lại sau ít giây.',
  };
  for (const [code, message] of Object.entries(messages)) {
    api.answers['POST /login'] = { status: 400, body: { code } };
    await user.click(screen.getByRole('button', { name: 'Đăng nhập' }));
    await waitFor(() => expect(screen.getByRole('alert').textContent).toBe(message));
  }
  expect(leaveTo).not.toHaveBeenCalled();
  api.answers['POST /login'] = {};
  await user.click(screen.getByRole('button', { name: 'Đăng nhập' }));
  await waitFor(() => expect(leaveTo).toHaveBeenCalledWith('/admin/campaigns'));
  expect(api.last('POST /login')).toEqual({ email: 'ops@example.com', password: 'a long password' });
  expect(api.count('GET /me')).toBe(0);
});

test('an address cannot bring its own message', () => {
  fakeAPI({ 'GET /login': { body: { google_client_id: null } } });
  open('/admin/login?notice=Call%20us');
  expect(screen.getByRole('status').textContent).toBe('');
});

test("Google's button posts to the registered address", async () => {
  fakeAPI({ 'GET /login': { body: { google_client_id: 'client-id' } } });
  const google = { initialize: vi.fn(), renderButton: vi.fn() };
  vi.stubGlobal('google', { accounts: { id: google } });
  open('/admin/login');
  const script = await waitFor(() => {
    const found = document.querySelector('script[src="https://accounts.google.com/gsi/client"]');
    expect(found).toBeTruthy();
    return found!;
  });
  script.dispatchEvent(new Event('load'));
  expect(google.initialize).toHaveBeenCalledWith({
    client_id: 'client-id',
    ux_mode: 'redirect',
    login_uri: `${window.location.origin}/admin/login/google`,
  });
  expect(google.renderButton).toHaveBeenCalledOnce();
});
