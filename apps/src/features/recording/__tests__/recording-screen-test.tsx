import { act, fireEvent, screen } from '@testing-library/react-native';
import { Alert, Linking } from 'react-native';

import { duration } from '@/styles/tokens';
import { phone } from '@/testing/fake-recorder';
import { renderSignedIn } from '@/testing/screen';
import { ride, walk } from '@/testing/track';

import { notifyRecordingChanged } from '../recording-changes';
import { RecordingScreen } from '../recording-screen';

const mockMapOpened = jest.fn();
jest.mock('../live-map', () => {
  const { useEffect } = jest.requireActual<typeof import('react')>('react');
  return { LiveMap: () => { useEffect(() => { mockMapOpened(); }, []); return null; } };
});

beforeEach(() => mockMapOpened.mockClear());

const render = () => renderSignedIn(RecordingScreen, ['activities/[id]']);

async function startWalk() {
  await render();
  await fireEvent.press(await screen.findByText('Bắt đầu'));
  return screen.findByRole('button', { name: 'Kết thúc' });
}

test('shows the GPS signal and how points count before the start', async () => {
  phone.position = { latitude: 10.7769, longitude: 106.7009, accuracy: 5, recordedAt: Date.now() };
  await render();

  expect(await screen.findByLabelText('GPS tốt')).toBeOnTheScreen();
  expect(screen.queryByText('GPS tốt')).not.toBeOnTheScreen();
  expect(screen.getByText('Điểm tính theo số bước')).toBeOnTheScreen();
  expect(screen.queryByText('Vị trí chỉ được lưu trong lúc ghi.')).not.toBeOnTheScreen();

  await act(() => jest.advanceTimersByTimeAsync(20_000));
  expect(screen.getByText('Đang tìm GPS')).toBeOnTheScreen();
});

test('says that GPS is off and when location is saved until location is allowed', async () => {
  await render();
  expect(await screen.findByText('GPS chưa bật')).toBeOnTheScreen();
  expect(screen.getByText('Vị trí chỉ được lưu trong lúc ghi.')).toBeOnTheScreen();
  expect(screen.getByRole('header', { name: 'Sẵn sàng ghi buổi tập' })).toBeOnTheScreen();
});

test('keeps the same map when the recording starts', async () => {
  await startWalk();
  expect(mockMapOpened).toHaveBeenCalledTimes(1);
});

test('starts a recording, and shows its time, distance and pace', async () => {
  await startWalk();
  expect(await screen.findByRole('header', { name: 'Đang ghi buổi tập' })).toBeOnTheScreen();
  expect(screen.getByLabelText('Quãng đường: 0,00 km')).toBeOnTheScreen();

  // 300 meters in the 200 seconds since the start.
  const startedAt = phone.active!.startedAt;
  phone.tracks = { 'recording-1': walk({ meters: 300 }).map((point, index) => ({ ...point, recordedAt: startedAt + index * 2_000 })) };
  await act(() => jest.advanceTimersByTimeAsync(200_000));
  await act(async () => notifyRecordingChanged());
  expect(await screen.findByLabelText('Quãng đường: 0,30 km')).toBeOnTheScreen();
  expect(screen.getByText('03:20')).toBeOnTheScreen();
  expect(screen.getByText(/^11:\d\d$/)).toBeOnTheScreen();
});

test('says that distance is not counted while moving too fast', async () => {
  await startWalk();
  const startedAt = phone.active!.startedAt;
  const points = [...walk({ meters: 30 }), ...ride({ from: 30, meters: 300, since: 20 })];
  phone.tracks = { 'recording-1': points.map((point) => ({ ...point, recordedAt: point.recordedAt - points[0].recordedAt + startedAt })) };
  await act(() => jest.advanceTimersByTimeAsync(40_000));
  await act(async () => notifyRecordingChanged());

  expect(await screen.findByText('Bạn đang di chuyển quá nhanh, quãng đường tạm không được tính.')).toBeOnTheScreen();
  expect(screen.getByLabelText('Quãng đường: 0,03 km')).toBeOnTheScreen();
});

test('explains a denied permission and does not record', async () => {
  phone.access = 'denied';
  await render();
  await fireEvent.press(await screen.findByText('Bắt đầu'));

  expect(await screen.findByText('Dibo cần quyền vị trí để ghi quãng đường. Số bước và điểm hằng ngày của bạn không bị ảnh hưởng.')).toBeOnTheScreen();
  expect(screen.queryByText('Mở Cài đặt')).not.toBeOnTheScreen();
  expect(phone.active).toBeNull();
});

test('opens the settings when only they can give access', async () => {
  phone.access = 'blocked';
  const openSettings = jest.spyOn(Linking, 'openSettings').mockResolvedValue();
  await render();
  await fireEvent.press(await screen.findByText('Bắt đầu'));

  await fireEvent.press(await screen.findByText('Mở Cài đặt'));
  expect(openSettings).toHaveBeenCalledTimes(1);
});

test('names the GPS signal when it is lost while recording', async () => {
  await startWalk();
  await act(() => jest.advanceTimersByTimeAsync(20_000));
  expect(screen.getByText('Đang tìm GPS')).toBeOnTheScreen();
});

test('shows a paused recording that was interrupted', async () => {
  phone.active = {
    id: 'recording-1', status: 'paused', interrupted: true, startedAt: Date.now() - 900_000, recordedMs: 312_000, segmentStartedAt: null, upload: 'kept',
  };
  await render();

  expect(await screen.findByText('Bản ghi đã bị gián đoạn')).toBeOnTheScreen();
  expect(screen.getByText('Đang tạm dừng buổi tập')).toBeOnTheScreen();
  expect(screen.getByText('05:12')).toBeOnTheScreen();
  expect(screen.getByText('Ghi tiếp')).toBeOnTheScreen();
});

test('finishes the recording when the button is held', async () => {
  const ask = jest.spyOn(Alert, 'alert');
  await fireEvent(await startWalk(), 'longPress');
  await act(() => jest.advanceTimersByTimeAsync(duration.hold));

  expect(screen).toHavePathname('/activities/recording-1');
  expect(phone.finished).toHaveLength(1);
  expect(ask).not.toHaveBeenCalled();
});

test('keeps recording when the finish button is tapped', async () => {
  const ask = jest.spyOn(Alert, 'alert').mockImplementation();
  await fireEvent.press(await startWalk());
  await act(() => jest.advanceTimersByTimeAsync(duration.hold * 2));

  expect(ask).not.toHaveBeenCalled();
  expect(phone.active).not.toBeNull();
  expect(phone.finished).toHaveLength(0);
});

test('asks a screen reader user before finishing', async () => {
  const ask = jest.spyOn(Alert, 'alert').mockImplementation();
  await fireEvent(await startWalk(), 'accessibilityTap');
  expect(phone.active).not.toBeNull();

  const choices = ask.mock.calls[0][2]!;
  expect(choices.map(({ text }) => text)).toEqual(['Ghi tiếp', 'Kết thúc']);
  await act(async () => choices[1].onPress!());
  expect(screen).toHavePathname('/activities/recording-1');
});

test('keeps recording and can be held again when finishing fails', async () => {
  const button = await startWalk();
  phone.broken = true;
  await fireEvent(button, 'longPress');
  await act(() => jest.advanceTimersByTimeAsync(duration.hold));

  expect(await screen.findByText('Chưa thể thực hiện. Hãy thử lại.')).toBeOnTheScreen();
  expect(phone.active).not.toBeNull();
  phone.broken = false;
  await fireEvent(screen.getByRole('button', { name: 'Kết thúc' }), 'longPress');
  await act(() => jest.advanceTimersByTimeAsync(duration.hold));
  expect(screen).toHavePathname('/activities/recording-1');
});

test('can try again when the recording cannot be read', async () => {
  phone.broken = true;
  await render();
  expect(await screen.findByText('Chưa thể mở bản ghi trên điện thoại này.')).toBeOnTheScreen();

  phone.broken = false;
  await fireEvent.press(screen.getByText('Thử lại'));
  expect(await screen.findByText('Bắt đầu')).toBeOnTheScreen();
});
