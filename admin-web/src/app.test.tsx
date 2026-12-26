import { screen, waitFor, within } from '@testing-library/react';
import { expect, test, vi } from 'vitest';

import { campaign, challenge, fakeAPI, hold, open, walker } from './test-api';

const offline = () => Promise.reject(new TypeError('Failed to fetch'));
const partners = { body: { partners: [{ id: 'p1', name: 'Quán Mẫu', campaigns: 2 }] } };
const saved = { 'GET /campaigns/c1': { body: campaign } };
const report = {
  signups: 4,
  consented: 3,
  synced: 2,
  earners: 2,
  redeemers: 0,
  d1: { eligible: 0, retained: 0 },
  d7: { eligible: 2, retained: 1 },
  accepted_steps: 10001,
  award_days: 2,
  points_awarded: 5000,
  points_spent: 0,
  redemptions: 0,
  reward_cost_vnd: 50000,
  uncosted_redemptions: 3,
};

test.each([
  ['/admin', 'Chiến dịch'],
  ['/admin/campaigns', 'Chiến dịch'],
  ['/admin/campaigns?page=2', 'Chiến dịch'],
  ['/admin/campaigns/new?partner=p1', 'Chiến dịch mới'],
  ['/admin/campaigns/c1', 'Giảm 30.000đ'],
  ['/admin/partners', 'Đối tác'],
  ['/admin/challenges', 'Thử thách'],
  ['/admin/challenges/new', 'Thử thách mới'],
  ['/admin/challenges/h1', 'Tuần đi bộ'],
  ['/admin/holds', 'Duyệt điểm'],
  ['/admin/users?q=walker', 'Người dùng'],
  ['/admin/users/u1', 'walker@example.com'],
  ['/admin/analytics?from=2026-12-01&to=2026-12-24', 'Báo cáo thử nghiệm'],
  ['/admin/nothing', 'Không tìm thấy'],
])('%s opens its page', async (path, heading) => {
  fakeAPI({
    ...saved,
    'GET /campaigns?page=1': { body: { campaigns: [campaign], next_page: 2 } },
    'GET /campaigns?page=2': { body: { campaigns: [campaign], next_page: null } },
    'GET /partners': partners,
    'GET /challenges?page=1': { body: { challenges: [challenge], next_page: null } },
    'GET /challenges/h1': { body: challenge },
    'GET /holds?status=open': { body: { holds: [hold], next_cursor: null } },
    'GET /users?q=walker': { body: { users: [walker], limit: 50 } },
    'GET /users/u1': { body: walker },
    'GET /analytics?from=2026-12-01&to=2026-12-24': { body: report },
  });
  open(path);
  expect(await screen.findByRole('heading', { level: 1, name: heading })).toBeTruthy();
});

test('campaigns list their status and stock, a page at a time', async () => {
  fakeAPI({
    'GET /campaigns?page=1': { body: { campaigns: [{ ...campaign, status: 'no_codes' }], next_page: 2 } },
    'GET /campaigns?page=2': { body: { campaigns: [], next_page: null } },
  });
  const { user } = open('/admin/campaigns');
  const row = (await screen.findByRole('link', { name: 'Giảm 30.000đ' })).closest('tr')!;
  expect(within(row).getAllByRole('cell').map((cell) => cell.textContent)).toEqual([
    'Giảm 30.000đ', 'Quán Mẫu', 'Hết mã', '1.000', '3', '1.200',
  ]);
  await user.click(screen.getByRole('link', { name: 'Trang sau' }));
  await screen.findByText('Trang này không có chiến dịch nào.');
  expect(screen.getByRole('link', { name: 'Trang trước' }).getAttribute('href')).toBe('/admin/campaigns?page=1');
});

test('a page that cannot load offers another try', async () => {
  const api = fakeAPI({ 'GET /campaigns?page=1': { status: 400, body: { code: 'invalid_request' } } });
  const { user } = open('/admin/campaigns');
  await user.click(await screen.findByRole('button', { name: 'Thử lại' }));
  api.answers['GET /campaigns?page=1'] = { body: { campaigns: [], next_page: null } };
  await user.click(await screen.findByRole('button', { name: 'Thử lại' }));
  await screen.findByText(/Chưa có chiến dịch nào/);
});

test('a refused campaign keeps its inputs and marks what to fix', async () => {
  const api = fakeAPI({
    ...saved,
    'GET /partners': partners,
    'POST /campaigns': { status: 400, body: { code: 'invalid_fields', fields: ['title', 'limit_per_user'] } },
  });
  const { user } = open('/admin/campaigns/new?partner=p1');
  await user.type(await screen.findByLabelText('Tên ưu đãi'), 'Trà đá');
  await user.selectOptions(screen.getByLabelText('Danh mục'), 'coffee');
  await user.type(screen.getByLabelText('Giá (điểm)'), '500');
  await user.type(screen.getByLabelText('Điều kiện sử dụng'), 'Một ly');
  await user.click(screen.getByRole('button', { name: 'Tạo chiến dịch' }));

  await screen.findByText('Chưa lưu. Hãy sửa các mục được đánh dấu.');
  const title = screen.getByLabelText<HTMLInputElement>('Tên ưu đãi');
  expect(title.value).toBe('Trà đá');
  expect(title.getAttribute('aria-describedby')).toBe('title-error');
  expect(document.activeElement).toBe(title);
  expect(screen.getByText('Nhập số nguyên từ 1 đến 1.000, hoặc để trống.')).toBeTruthy();

  const first = api.last('POST /campaigns') as { id: string };
  expect(first).toMatchObject({ partner_id: 'p1', title: 'Trà đá', points_price: 500, limit_per_user: 1 });
  api.answers['POST /campaigns'] = {};
  api.answers[`GET /campaigns/${first.id}`] = { body: { ...campaign, id: first.id } };
  await user.click(screen.getByRole('button', { name: 'Tạo chiến dịch' }));
  await screen.findByText('Đã tạo chiến dịch. Hãy nhập mã rồi bật chiến dịch.');
  expect(api.last('POST /campaigns')).toMatchObject({ id: first.id }); // the same campaign, not a second one
  expect(window.location.pathname).toBe(`/admin/campaigns/${first.id}`);
});

test('editing a campaign sends its limit and turning it on refreshes its status', async () => {
  const api = fakeAPI({ ...saved, 'PUT /campaigns/c1': {}, 'PUT /campaigns/c1/active': {} });
  const { user } = open('/admin/campaigns/c1');
  const limit = await screen.findByLabelText(/Số lần đổi tối đa mỗi người/);
  await user.clear(limit);
  await user.click(screen.getByRole('button', { name: 'Lưu thay đổi' }));
  await screen.findByText('Đã lưu thay đổi.');
  expect(api.last('PUT /campaigns/c1')).toMatchObject({ limit_per_user: null, unit_cost_vnd: 20000 });

  api.answers['GET /campaigns/c1'] = { body: { ...campaign, active: true, status: 'live' } };
  await user.click(screen.getByRole('button', { name: 'Bật chiến dịch' }));
  await screen.findByText('Đang hiển thị');
  expect(api.last('PUT /campaigns/c1/active')).toEqual({ active: true });
  expect(screen.getByRole('button', { name: 'Tắt chiến dịch' })).toBeTruthy();
});

test('a new challenge has no suggested numbers and is created once', async () => {
  const api = fakeAPI({ 'POST /challenges': { status: 400, body: { code: 'invalid_fields', fields: ['first_day'] } } });
  const { user } = open('/admin/challenges/new');
  const target = await screen.findByLabelText<HTMLInputElement>('Mục tiêu (tổng số bước)');
  expect([target.value, screen.getByLabelText<HTMLInputElement>(/Điểm thưởng/).value]).toEqual(['', '']);
  await user.type(screen.getByLabelText('Tên thử thách'), 'Tuần đi bộ');
  await user.type(screen.getByLabelText(/Ngày đầu tiên/), '2026-12-28');
  await user.type(screen.getByLabelText('Ngày cuối cùng'), '2027-01-03');
  await user.type(target, '50000');
  await user.click(screen.getByRole('button', { name: 'Tạo thử thách' }));
  await screen.findByText('Chọn ngày từ hôm nay trở đi.');

  const first = api.last('POST /challenges') as { id: string };
  expect(first).toEqual({
    id: first.id, title: 'Tuần đi bộ', first_day: '2026-12-28', last_day: '2027-01-03', target_steps: 50000, reward_points: null,
  });
  api.answers['POST /challenges'] = {};
  api.answers[`GET /challenges/${first.id}`] = { body: { ...challenge, id: first.id } };
  await user.click(screen.getByRole('button', { name: 'Tạo thử thách' }));
  await screen.findByText('Đã tạo thử thách. Người dùng chỉ thấy sau khi bạn bật.');
  expect(api.last('POST /challenges')).toMatchObject({ id: first.id });
});

test('a challenge explains an overlap, and keeps its rules once it has started', async () => {
  const api = fakeAPI({
    'GET /challenges/h1': { body: challenge },
    'PUT /challenges/h1': {},
    'PUT /challenges/h1/active': { status: 409, body: { code: 'challenge_overlap' } },
  });
  const { user } = open('/admin/challenges/h1');
  await user.click(await screen.findByRole('button', { name: 'Bật thử thách' }));
  await screen.findByText('Đã có thử thách khác đang bật trong những ngày này.');

  api.answers['PUT /challenges/h1/active'] = {};
  api.answers['GET /challenges/h1'] = { body: { ...challenge, active: true, status: 'active', started: true } };
  await user.click(screen.getByRole('button', { name: 'Bật thử thách' }));
  await screen.findByText('Đang diễn ra');
  expect(screen.getByLabelText<HTMLInputElement>('Mục tiêu (tổng số bước)').readOnly).toBe(true);
  const title = screen.getByLabelText<HTMLInputElement>('Tên thử thách');
  await user.clear(title);
  await user.type(title, 'Tuần mới');
  await user.click(screen.getByRole('button', { name: 'Lưu thay đổi' }));
  await screen.findByText('Đã lưu thay đổi.');
  expect(api.last('PUT /challenges/h1')).toMatchObject({ title: 'Tuần mới', target_steps: 50000, reward_points: 200 });

  const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
  await user.click(screen.getByRole('button', { name: 'Tắt thử thách' }));
  expect(api.last('PUT /challenges/h1/active')).toEqual({ active: true }); // turning it off is final, so it asks first
  confirm.mockReturnValue(true);
  await user.click(screen.getByRole('button', { name: 'Tắt thử thách' }));
  await waitFor(() => expect(api.last('PUT /challenges/h1/active')).toEqual({ active: false }));
});

test('a failed change is not sent again', async () => {
  for (const answer of [offline, { status: 500, body: { code: 'internal_error' } }]) {
    const api = fakeAPI({ ...saved, 'PUT /campaigns/c1/active': answer });
    const { user, unmount } = open('/admin/campaigns/c1');
    await user.click(await screen.findByRole('button', { name: 'Bật chiến dịch' }));
    await screen.findByRole('alert');
    window.dispatchEvent(new Event('online'));
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(api.count('PUT /campaigns/c1/active')).toBe(1);
    unmount();
  }
});

test('an import explains a refusal, then reports the counts and forgets the codes', async () => {
  const api = fakeAPI({
    ...saved,
    'POST /campaigns/c1/codes': { status: 400, body: { code: 'invalid_codes', lines: [2, 5], line_count: 1205 } },
  });
  const { user } = open('/admin/campaigns/c1');
  const codes = await screen.findByLabelText<HTMLTextAreaElement>('Dán mã, mỗi dòng một mã');
  await user.type(codes, 'SECRET-1');
  await user.click(screen.getByRole('button', { name: 'Nhập mã' }));
  await screen.findByText(/Chưa nhập mã nào\. .* Kiểm tra dòng 2, 5 và 1\.203 dòng khác\./);
  expect(codes.value).toBe('SECRET-1');
  const sent = api.last('POST /campaigns/c1/codes') as FormData;
  expect(sent.get('codes')).toBe('SECRET-1');
  expect(sent.has('file')).toBe(false);

  api.answers['POST /campaigns/c1/codes'] = { body: { added: 1000, duplicates: 1, elsewhere: 2 } };
  api.answers['GET /campaigns/c1'] = { body: { ...campaign, codes_left: 1003 } };
  await user.click(screen.getByRole('button', { name: 'Nhập mã' }));
  await screen.findByText('Đã thêm 1.000 mã. Bỏ qua 1 mã trùng. Bỏ qua 2 mã đã có trong chiến dịch khác của đối tác này.');
  expect(codes.value).toBe('');
  expect(screen.getByText('1.003')).toBeTruthy();
});

test('a file of codes is sent as a file', async () => {
  const api = fakeAPI({ ...saved, 'POST /campaigns/c1/codes': { body: { added: 1, duplicates: 0, elsewhere: 0 } } });
  const { user } = open('/admin/campaigns/c1');
  await user.upload(await screen.findByLabelText(/Hoặc chọn tệp/), new File(['A-1'], 'codes.csv', { type: 'text/csv' }));
  await user.click(screen.getByRole('button', { name: 'Nhập mã' }));
  await screen.findByText('Đã thêm 1 mã.');
  expect(((api.last('POST /campaigns/c1/codes') as FormData).get('file') as File).name).toBe('codes.csv');
});

test('partners are added once and renamed', async () => {
  const api = fakeAPI({
    'GET /partners': partners,
    'POST /partners': { status: 409, body: { code: 'partner_exists' } },
    'PUT /partners/p1': {},
  });
  const { user } = open('/admin/partners');
  const name = await screen.findByLabelText<HTMLInputElement>('Tên đối tác');
  await user.type(name, 'Quán Mới');
  await user.click(screen.getByRole('button', { name: 'Thêm' }));
  await screen.findByText('Đã có đối tác với tên này.');
  const { id } = api.last('POST /partners') as { id: string };
  api.answers['POST /partners'] = {};
  await user.click(screen.getByRole('button', { name: 'Thêm' }));
  await screen.findByText('Đã thêm đối tác.');
  expect(api.last('POST /partners')).toEqual({ id, name: 'Quán Mới' });
  expect(name.value).toBe('');

  await user.type(screen.getByLabelText('Tên của Quán Mẫu'), ' 2');
  await user.click(screen.getByRole('button', { name: 'Đổi tên' }));
  await screen.findByText('Đã đổi tên đối tác.');
  expect(api.last('PUT /partners/p1')).toEqual({ name: 'Quán Mẫu 2' });
});

test('searching for users changes the address', async () => {
  const api = fakeAPI({
    'GET /users?q=': { body: { users: [walker], limit: 1 } },
    'GET /users?q=a%25b': { body: { users: [], limit: 50 } },
  });
  const { user } = open('/admin/users');
  await screen.findByText(/Người dùng mới nhất, hiển thị 1 người đầu tiên/);
  expect(screen.getByText('<script>alert(1)</script>')).toBeTruthy(); // shown as text
  await user.type(screen.getByRole('searchbox'), 'a%b');
  await user.click(screen.getByRole('button', { name: 'Tìm' }));
  await screen.findByText('Không tìm thấy người dùng nào khớp “a%b”.');
  expect(new URLSearchParams(window.location.search).get('q')).toBe('a%b');
  expect(api.count('GET /users?q=a%25b')).toBe(1);
});

test('a user page shows points, vouchers and flags', async () => {
  fakeAPI({ 'GET /users/u1': { body: walker } });
  open('/admin/users/u1');
  await screen.findByText('Đang tích điểm');
  for (const text of ['40 điểm', '02/12/2026 01:00', 'Số bước tăng đột ngột', 'Điểm từ bước chân', '+50', '−10', 'CODE-1', 'Người dùng chưa ghi buổi nào.']) {
    expect(screen.getAllByText(text).length).toBeGreaterThan(0);
  }
});

test('suspending earning needs a note and adds to the trail', async () => {
  const api = fakeAPI({
    'GET /users/u1': { body: walker },
    'POST /users/u1/earning': { status: 400, body: { code: 'invalid_note' } },
  });
  const { user } = open('/admin/users/u1');
  const note = await screen.findByLabelText<HTMLTextAreaElement>('Lý do (bắt buộc, lưu vào nhật ký)');
  await user.type(note, 'Tăng bước nhiều ngày');
  await user.click(screen.getByRole('button', { name: 'Tạm dừng tích điểm' }));
  await screen.findByText('Nhập lý do, tối đa 500 ký tự.');
  expect(note.value).toBe('Tăng bước nhiều ngày');

  const change = { suspended: true, note: 'Tăng bước nhiều ngày', operator_id: 'op', created_at: '2026-12-24T01:00:00Z' };
  api.answers['POST /users/u1/earning'] = {};
  api.answers['GET /users/u1'] = { body: { ...walker, earning: { suspended: true, held_points: 30, under_review_points: 0, changes: [change] } } };
  await user.click(screen.getByRole('button', { name: 'Tạm dừng tích điểm' }));
  await screen.findByText('Đang tạm dừng tích điểm');
  expect(api.last('POST /users/u1/earning')).toEqual({ suspended: true, note: 'Tăng bước nhiều ngày' });
  expect(screen.getByText(/30 điểm sẽ được cộng vào ví ngay/)).toBeTruthy();
  expect(screen.getByRole('cell', { name: 'Tăng bước nhiều ngày' })).toBeTruthy();
  expect(note.value).toBe('');
});

test('a flag can be reviewed, and reviewed again', async () => {
  const api = fakeAPI({ 'GET /users/u1': { body: walker }, 'POST /users/u1/step-flags/7/reviews': {} });
  const { user } = open('/admin/users/u1#flags');
  await user.selectOptions(await screen.findByLabelText(/Kết luận cho ngày 20\/12\/2026/), 'cleared');
  await user.type(screen.getByLabelText(/Ghi chú cho ngày 20\/12\/2026/), 'Đi bộ gây quỹ');
  const review = { decision: 'cleared', note: 'Đi bộ gây quỹ', created_at: '2026-12-24T01:00:00Z' };
  api.answers['GET /users/u1'] = { body: { ...walker, flags: [{ ...walker.flags[0], review }] } };
  await user.click(screen.getByRole('button', { name: 'Lưu' }));
  await screen.findByText('Đã lưu kết luận.');
  expect(api.last('POST /users/u1/step-flags/7/reviews')).toEqual({ decision: 'cleared', note: 'Đi bộ gây quỹ' });
  expect(screen.getByText(/Hợp lệ · 24\/12\/2026 08:00/).className).toBe('status live');
  expect(screen.getByRole('button', { name: 'Đổi kết luận' })).toBeTruthy();
  expect(Element.prototype.scrollIntoView).toHaveBeenCalledOnce();
});

test('GPS evidence shows its limits and what broke them', async () => {
  const gps = {
    ...walker.gps!,
    recordings: [
      { id: 'g1', kind: 'walk', started_at: '2026-12-20T01:00:00Z', distance_meters: 1200, moving_seconds: 121, speed_mps: 9.9, too_fast: true, rejected_share: null, too_many_errors: false },
    ],
    days: [{ date: '2026-12-20', distance_meters: 1200, steps: null, meters_per_step: null, too_far: false }],
  };
  const flag = { id: '8', date: '2026-12-20', rule: 'gps_speed', steps: 0, review: null, measured: 9.9, recording_id: 'g1' };
  fakeAPI({ 'GET /users/u1': { body: { ...walker, gps, flags: [flag] } } });
  open('/admin/users/u1');
  expect((await screen.findByText('Quá nhanh')).className).toBe('status flagged');
  expect(screen.getByText('Chờ xem xét').className).toBe('status flagged');
  expect(screen.getByText('Chưa đủ dữ liệu')).toBeTruthy(); // a day without steps is not judged
  expect(screen.getByText(/đi bộ nhanh hơn 10,8 km\/h, chạy nhanh hơn 21,6 km\/h, hơn 30%/)).toBeTruthy();
  expect(screen.getAllByText(/35,6 km\/h/)).toHaveLength(2);
  expect(screen.getByText('Chưa đồng bộ')).toBeTruthy();
});

test('the report filters by sign-up date', async () => {
  const api = fakeAPI({
    'GET /analytics?from=&to=': { body: report },
    'GET /analytics?from=2026-12-02&to=2026-12-01': { status: 400, body: { code: 'invalid_request' } },
  });
  const { user } = open('/admin/analytics');
  const row = async (name: string) =>
    within((await screen.findByRole('rowheader', { name })).closest('tr')!).getAllByRole('cell').map((cell) => cell.textContent);
  expect(await row('Đồng ý chia sẻ dữ liệu sức khỏe')).toEqual(['3', '75%']);
  expect(await row('Quay lại ngày 1 (D1)')).toEqual(['0 / 0', '—']);
  expect(await row('Quay lại ngày 7 (D7)')).toEqual(['1 / 2', '50%']);
  expect(await row('Bước hợp lệ trung bình mỗi ngày')).toEqual(['5.001', '2 ngày có điểm']);
  expect(await row('Chi phí trên mỗi người đăng ký')).toEqual(['12.500 ₫', '']);
  expect(await row('Chi phí trên mỗi người đã đổi')).toEqual(['—', '']);
  expect(screen.getByText(/3 lượt đổi thuộc chiến dịch chưa có chi phí/)).toBeTruthy();

  await user.type(screen.getByLabelText('Đăng ký từ ngày'), '2026-12-02');
  await user.type(screen.getByLabelText('đến ngày'), '2026-12-01');
  await user.click(screen.getByRole('button', { name: 'Xem' }));
  await screen.findByText('Nhập ngày hợp lệ. Ngày kết thúc không được trước ngày bắt đầu.');
  expect(screen.queryByText('Chuyển đổi')).toBeNull();
  await waitFor(() => expect(api.count('GET /analytics?from=2026-12-02&to=2026-12-01')).toBe(1));
});

test('points on hold show their reasons and are decided once, with a note', async () => {
  const api = fakeAPI({
    'GET /holds?status=open': { body: { holds: [hold], next_cursor: '5' } },
    'POST /holds/5/decision': { status: 400, body: { code: 'invalid_note' } },
  });
  const { user } = open('/admin/holds');
  const row = (await screen.findByRole('link', { name: 'walker@example.com' })).closest('tr')!;
  expect(within(row).getAllByRole('cell').slice(1, 5).map((cell) => cell.textContent)).toEqual([
    '21/12/2026', '60.000', '100+200 thưởng thử thách', 'Số bước rất cao 60.000 bước',
  ]);
  expect(within(row).getByText('Tự động cộng lúc 28/12/2026 10:00')).toBeTruthy();
  expect(screen.getByRole('link', { name: 'Trang sau' }).getAttribute('href')).toBe('/admin/holds?status=open&cursor=5');

  await user.selectOptions(screen.getByLabelText(/Quyết định cho walker@example.com, ngày 21\/12\/2026/), 'approved');
  await user.type(screen.getByLabelText(/Lý do cho walker@example.com/), 'Đi bộ gây quỹ');
  const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
  await user.click(screen.getByRole('button', { name: 'Lưu' }));
  expect(api.count('POST /holds/5/decision')).toBe(0); // a decision is final, so it asks first
  confirm.mockReturnValue(true);
  await user.click(screen.getByRole('button', { name: 'Lưu' }));
  await screen.findByText('Nhập lý do, tối đa 500 ký tự.');

  api.answers['POST /holds/5/decision'] = {};
  api.answers['GET /holds?status=open'] = { body: { holds: [], next_cursor: null } };
  await user.click(screen.getByRole('button', { name: 'Lưu' }));
  await screen.findByText('Đã lưu quyết định.');
  expect(api.last('POST /holds/5/decision')).toEqual({ decision: 'approved', note: 'Đi bộ gây quỹ' });
  await screen.findByText('Không có điểm nào chờ duyệt.');
});

test('a hold that someone else decided first is read again', async () => {
  const api = fakeAPI({
    'GET /holds?status=open': { body: { holds: [hold], next_cursor: null } },
    'POST /holds/5/decision': { status: 409, body: { code: 'hold_decided' } },
  });
  const { user } = open('/admin/holds');
  vi.spyOn(window, 'confirm').mockReturnValue(true);
  await user.selectOptions(await screen.findByLabelText(/Quyết định cho/), 'rejected');
  await user.type(screen.getByLabelText(/Lý do cho/), 'Lắc điện thoại');
  api.answers['GET /holds?status=open'] = { body: { holds: [], next_cursor: null } };
  await user.click(screen.getByRole('button', { name: 'Lưu' }));
  await screen.findByText(/đã được quyết định trước đó/);
  await screen.findByText('Không có điểm nào chờ duyệt.');
  expect(api.count('POST /holds/5/decision')).toBe(1);
});

test('decided holds say who decided, or that it was automatic', async () => {
  const byOperator = { decision: 'rejected', operator_id: 'op', note: 'Lắc điện thoại', created_at: '2026-12-22T01:00:00Z' };
  const automatic = { decision: 'approved', operator_id: null, note: '', created_at: '2026-12-28T03:30:00Z' };
  fakeAPI({
    'GET /holds?status=decided': {
      body: { holds: [{ ...hold, decision: byOperator }, { ...hold, id: '4', decision: automatic }], next_cursor: null },
    },
  });
  open('/admin/holds?status=decided');
  await screen.findByText(/Không cộng điểm · 22\/12\/2026 08:00/);
  expect(screen.getByText('Lắc điện thoại')).toBeTruthy();
  expect(screen.getByText('Tự động sau 7 ngày')).toBeTruthy();
  expect(screen.queryByRole('button', { name: 'Lưu' })).toBeNull();
});

test('a user page links to points that wait for review', async () => {
  fakeAPI({ 'GET /users/u1': { body: { ...walker, earning: { ...walker.earning, under_review_points: 100 } } } });
  open('/admin/users/u1');
  await screen.findByText(/100 điểm/);
  expect(screen.getAllByRole('link', { name: 'Duyệt điểm' }).length).toBe(2); // the menu and the fact
});
