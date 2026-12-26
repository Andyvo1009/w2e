import { act, fireEvent, screen, waitFor } from '@testing-library/react-native';

import { shareCard } from '@/styles/recording';
import { spacing } from '@/styles/tokens';
import { phone } from '@/testing/fake-recorder';
import { renderSignedIn } from '@/testing/screen';
import { fix, walk } from '@/testing/track';

import type { MapPictureProps } from '../map-picture';
import { ShareActivity } from '../share-activity';
import { pickPhoto } from '../pick-photo';
import { copyImage, shareImage } from '../share-image';
import type { Recording } from '../types';

jest.mock('../pick-photo', () => ({ pickPhoto: jest.fn() }));
jest.mock('../share-image', () => ({ shareImage: jest.fn(), copyImage: jest.fn() }));

// Stands in for the native map. Each design has one.
const mockMaps: MapPictureProps[] = [];
jest.mock('../map-picture', () => ({
  MapPicture: (props: MapPictureProps) => {
    mockMaps.push(props);
    return null;
  },
}));

const activity: Recording = {
  id: 'walk-1', kind: 'walk', status: 'finished', interrupted: false, startedAt: Date.parse('2026-12-23T00:00:00Z'), recordedMs: 1_000_000, segmentStartedAt: null, upload: 'kept',
};
const Share = () => <ShareActivity userID="user-1" id="walk-1" />;
const choice = (name: string) => screen.getByRole('radio', { name });
const choose = (name: string) => fireEvent.press(choice(name));
const shareButton = () => screen.getByRole('button', { name: 'Chia sẻ ảnh' });
const preview = () => screen.getByRole('image');
// Only the maps on the screen can answer, so the others are ignored.
const finishMaps = (shown: boolean) => act(async () => mockMaps.splice(0).forEach(({ onDone }) => onDone(shown)));

async function open(track = walk({ meters: 1_500 }), recording = activity) {
  phone.finished = [recording];
  phone.tracks = { 'walk-1': track };
  await renderSignedIn(Share);
}

beforeEach(() => {
  mockMaps.length = 0;
  jest.mocked(pickPhoto).mockReset();
  jest.mocked(shareImage).mockReset().mockResolvedValue(undefined);
  jest.mocked(copyImage).mockReset().mockResolvedValue(undefined);
});

test('shows what will be shared and shares it only when asked', async () => {
  await open();

  expect(await screen.findByLabelText(/^Ảnh sẽ chia sẻ: Đi bộ, 23\/12\/2026, 1,50 km, .*nền bản đồ, có hình đường đi$/)).toBeOnTheScreen();
  await finishMaps(true);
  expect(shareImage).not.toHaveBeenCalled();
  await fireEvent.press(shareButton());
  expect(shareImage).toHaveBeenCalledTimes(1);
  expect(screen.queryByRole('alert')).toBeNull();
});

test('changes the design, the background and the line color', async () => {
  await open();
  await screen.findByRole('radio', { name: 'Dải số' });

  expect(choice('Dải số')).toBeChecked();
  await choose('Số liệu');
  expect(choice('Số liệu')).toBeChecked();

  await choose('Đêm');
  expect(preview().props.accessibilityLabel).toContain('nền đêm');
  expect(choice('Cam sáng')).toBeChecked();
  await choose('Vàng');
  expect(choice('Vàng')).toBeChecked();
  expect(choice('Liền')).toBeChecked();
  await choose('Nét đứt');
  expect(choice('Nét đứt')).toBeChecked();
  expect(choice('Vàng')).toBeChecked();
});

test('selects the design that was swiped to', async () => {
  await open();
  // The test screen is wide enough for a design at its full size.
  const x = 2 * (shareCard.width + spacing.md);
  const list = (await screen.findByRole('image')).parent!.parent!;
  await fireEvent(list, 'momentumScrollEnd', { nativeEvent: { contentOffset: { x } } });

  expect(choice('Góc ảnh')).toBeChecked();
});

test('hides the ends every time until the user shows them', async () => {
  await open();
  const hidden = await screen.findByRole('switch', { name: 'Ẩn điểm bắt đầu và kết thúc' });

  for (const background of ['Xanh dương', 'Bản đồ', 'Bản đồ tối', 'Vệ tinh', 'Trong suốt']) {
    await choose(background);
    expect(hidden).toBeChecked();
  }
  await fireEvent(hidden, 'valueChange', false);
  expect(screen.getByText('Người xem có thể đoán được nơi bạn ở hoặc hay lui tới.')).toBeOnTheScreen();
});

test('places the map by the visible part of the route only', async () => {
  // The start is far to the west of the rest, so it would move the map.
  const track = [...walk({ meters: 600 }), ...Array.from({ length: 300 }, (_, index) => fix({ seconds: 402 + index * 2, east: 600, north: index * 3 }))];
  await open(track);
  await screen.findByRole('image');
  await choose('Bản đồ');
  const hidden = mockMaps.at(-1)!.area;
  await fireEvent(screen.getByRole('switch'), 'valueChange', false);
  const shown = mockMaps.at(-1)!.area;

  expect(hidden.longitude).toBeGreaterThan(shown.longitude);
  expect(hidden.latitudeDelta).toBeLessThan(shown.latitudeDelta);
});

test('draws the map in the chosen style', async () => {
  await open();
  await screen.findByRole('image');

  for (const [background, look] of [['Bản đồ', 'light'], ['Bản đồ tối', 'dark'], ['Vệ tinh', 'satellite']]) {
    await choose(background);
    expect(mockMaps.at(-1)!.look).toBe(look);
  }
});

test('waits for the map before sharing, and can load it again', async () => {
  await open();
  await screen.findByRole('image');
  expect(shareButton()).toBeDisabled();

  await finishMaps(false);
  expect(screen.getByRole('alert')).toHaveTextContent(/^Chưa tải được bản đồ/);
  expect(shareButton()).toBeDisabled();

  await fireEvent.press(screen.getByText('Tải lại bản đồ'));
  expect(screen.queryByRole('alert')).toBeNull();
  await finishMaps(true);
  expect(shareButton()).toBeEnabled();
});

test('loads the map again for a design that was far from the chosen one', async () => {
  await open();
  await screen.findByRole('image');
  await finishMaps(true);
  expect(shareButton()).toBeEnabled();

  await choose('Số lớn');
  expect(shareButton()).toBeDisabled();
  await finishMaps(true);
  expect(shareButton()).toBeEnabled();
  await choose('Dải số');
  expect(shareButton()).toBeDisabled();
});

test('uses the photo that the user picks, and keeps the background when none is picked', async () => {
  await open();
  await screen.findByRole('image');
  jest.mocked(pickPhoto).mockResolvedValueOnce(null);
  await choose('Ảnh của bạn');
  expect(choice('Bản đồ')).toBeChecked();

  jest.mocked(pickPhoto).mockResolvedValueOnce('file:///photo.jpg');
  await choose('Ảnh của bạn');
  expect(choice('Ảnh của bạn')).toBeChecked();
  // The photo is not on the screen yet.
  expect(shareButton()).toBeDisabled();

  // Going back to the photo does not ask for it again.
  await choose('Đêm');
  await choose('Ảnh của bạn');
  expect(pickPhoto).toHaveBeenCalledTimes(2);
  jest.mocked(pickPhoto).mockRejectedValueOnce(new Error('Cannot read the photo'));
  await fireEvent.press(screen.getByRole('button', { name: 'Đổi ảnh' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('Chưa thể thực hiện. Hãy thử lại.');
  expect(choice('Ảnh của bạn')).toBeChecked();
});

test('copies a transparent image', async () => {
  await open();
  await screen.findByRole('image');
  expect(screen.queryByText('Sao chép')).toBeNull();
  await choose('Trong suốt');
  await fireEvent.press(screen.getByRole('button', { name: 'Sao chép' }));

  expect(copyImage).toHaveBeenCalledTimes(1);
  expect(await screen.findByRole('button', { name: 'Đã sao chép' })).toBeOnTheScreen();
  // The copy is out of date after another choice.
  await choose('Số liệu');
  expect(screen.queryByText('Đã sao chép')).toBeNull();
});

test('offers only the numbers when the whole route is near its ends', async () => {
  await open(walk({ meters: 390 }));

  expect(await screen.findByLabelText(/không có hình đường đi$/)).toBeOnTheScreen();
  expect(screen.queryByRole('radio', { name: 'Đường đi' })).toBeNull();
  expect(screen.queryByRole('radio', { name: 'Tối giản' })).toBeNull();
  expect(screen.queryByRole('radio', { name: 'Bản đồ' })).toBeNull();
  expect(choice('Xanh dương')).toBeChecked();
  expect(screen.queryByText('Kiểu đường đi')).toBeNull();
  expect(screen.queryByText('Màu đường đi')).toBeNull();
  await fireEvent.press(shareButton());
  expect(shareImage).toHaveBeenCalledTimes(1);

  await fireEvent(screen.getByRole('switch'), 'valueChange', false);
  expect(choice('Đường đi')).toBeOnTheScreen();
});

test('says when there is nothing to share', async () => {
  await open([]);

  expect(await screen.findByText('Buổi tập này không có quãng đường để chia sẻ.')).toBeOnTheScreen();
  expect(screen.queryByRole('button', { name: 'Chia sẻ ảnh' })).toBeNull();
});

test('can try again when the image could not be made', async () => {
  jest.mocked(shareImage).mockRejectedValueOnce(new Error('No space left'));
  await open();
  await screen.findByRole('image');
  await finishMaps(true);
  await fireEvent.press(shareButton());

  expect(await screen.findByRole('alert')).toHaveTextContent('Chưa thể thực hiện. Hãy thử lại.');
  await waitFor(() => expect(shareButton()).toBeEnabled());
  await fireEvent.press(shareButton());
  expect(screen.queryByRole('alert')).toBeNull();
});
