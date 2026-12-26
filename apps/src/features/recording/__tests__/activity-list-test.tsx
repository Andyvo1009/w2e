import { fireEvent, screen } from '@testing-library/react-native';

import { answer, offline, silent } from '@/testing/fake-api';
import { phone } from '@/testing/fake-recorder';
import { renderSignedIn } from '@/testing/screen';
import { walk } from '@/testing/track';

import { ActivityList } from '../activity-list';
import type { RecordingSummary } from '../dto';
import type { Recording } from '../types';

const onPhone: Recording = {
  id: 'on-phone', status: 'finished', interrupted: false, startedAt: Date.parse('2026-12-23T00:00:00Z'), recordedMs: 600_000, segmentStartedAt: null, upload: 'uploaded',
};
const onServer: RecordingSummary = {
  id: 'on-server', started_at: '2026-12-22T00:00:00Z', active_seconds: 900, distance_meters: 2_000, route_status: 'deleted',
};
const List = () => <ActivityList userID="user-1" />;
const render = () => renderSignedIn(List, ['activities/[id]']);

beforeEach(() => answer({ 'GET recordings': { recordings: [], next_cursor: null } }));

test('lists the recordings on the phone and on the server once, with the week total', async () => {
  phone.finished = [onPhone];
  phone.tracks = { 'on-phone': walk({ meters: 900 }) };
  answer({ 'GET recordings': { recordings: [{ ...onServer, id: 'on-phone', started_at: '2026-12-23T00:00:00Z' }, onServer], next_cursor: null } });
  await render();

  expect(await screen.findByLabelText('Quãng đường tuần này: 2,90 km. 2 buổi, 25 phút.')).toBeOnTheScreen();
  expect(screen.getAllByRole('button', { name: /^Đi bộ thứ tư, 23\/12, 0,90 km/ })).toHaveLength(1);
  await fireEvent.press(screen.getByRole('button', { name: /^Chạy bộ thứ ba, 22\/12, 2,00 km/ }));
  expect(screen).toHavePathname('/activities/on-server');
});

test('does not call a recording a walk or a run when it is too short to tell', async () => {
  phone.finished = [onPhone];
  phone.tracks = { 'on-phone': walk({ meters: 60 }) };
  await render();

  expect(await screen.findByRole('button', { name: /^Buổi tập thứ tư, 23\/12, 0,06 km/ })).toBeOnTheScreen();
});

test('shows that it is loading', async () => {
  answer({ 'GET recordings': silent });
  await render();

  expect(await screen.findByLabelText('Đang tải các buổi tập')).toBeOnTheScreen();
});

test('says when nothing was recorded', async () => {
  await render();

  expect(await screen.findByText('Chưa có buổi tập nào')).toBeOnTheScreen();
});

test('shows what is on the phone without a connection', async () => {
  phone.finished = [onPhone];
  phone.tracks = { 'on-phone': walk({ meters: 900 }) };
  answer({ 'GET recordings': offline });
  await render();

  expect(await screen.findByText('Chưa tải được các buổi tập chỉ có trên Dibo.')).toBeOnTheScreen();
  expect(await screen.findByRole('button', { name: /^Đi bộ thứ tư/ })).toBeOnTheScreen();

  answer({ 'GET recordings': { recordings: [onServer], next_cursor: null } });
  await fireEvent.press(screen.getByText('Thử lại'));
  expect(await screen.findByRole('button', { name: /^Chạy bộ thứ ba/ })).toBeOnTheScreen();
});

test('does not call an empty phone without a connection an empty history', async () => {
  answer({ 'GET recordings': offline });
  await render();

  expect(await screen.findByText('Chưa thể tải các buổi tập đã sao lưu.')).toBeOnTheScreen();
  expect(screen.queryByText('Chưa có buổi tập nào')).not.toBeOnTheScreen();
});

test('says when the recordings on the phone cannot be read', async () => {
  phone.broken = true;
  await render();
  expect(await screen.findByText('Chưa thể mở các buổi tập trên điện thoại này.')).toBeOnTheScreen();

  phone.broken = false;
  phone.finished = [onPhone];
  phone.tracks = { 'on-phone': walk({ meters: 900 }) };
  await fireEvent.press(screen.getByText('Thử lại'));
  expect(await screen.findByRole('button', { name: /^Đi bộ thứ tư/ })).toBeOnTheScreen();
});
