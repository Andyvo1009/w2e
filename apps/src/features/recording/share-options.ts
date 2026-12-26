import { palette } from '@/styles/tokens';

// How the numbers and the route are arranged. Most keep the numbers small, so the picture leads.
export const designs = [
  { value: 'strip', label: 'Dải số', needsRoute: false },
  { value: 'framed', label: 'Khung ảnh', needsRoute: false },
  { value: 'corner', label: 'Góc ảnh', needsRoute: false },
  { value: 'minimal', label: 'Tối giản', needsRoute: true },
  { value: 'route', label: 'Đường đi', needsRoute: true },
  { value: 'stats', label: 'Số liệu', needsRoute: false },
  { value: 'number', label: 'Số lớn', needsRoute: false },
] as const;

export type Design = (typeof designs)[number]['value'];

// `edge` keeps the line apart from a map or a photo, which can have any color behind it.
export const lineColors = {
  white: { label: 'Trắng', color: palette.surface, edge: 'dark' },
  black: { label: 'Đen', color: palette.black, edge: 'light' },
  orange: { label: 'Cam', color: palette.orange, edge: 'light' },
  brightOrange: { label: 'Cam sáng', color: palette.brightOrange, edge: 'dark' },
  yellow: { label: 'Vàng', color: palette.sun, edge: 'dark' },
  red: { label: 'Đỏ', color: palette.sunset, edge: 'light' },
  green: { label: 'Xanh', color: palette.river, edge: 'light' },
} as const;

export type LineColor = keyof typeof lineColors;

// `width` and `dashes` are multiples of the line width of the design. Dashes take turns with gaps,
// measured without the round ends, so a dash of 0 is a dot. A `core` is a thin line of the edge color.
type LineTypeOption = { label: string; width: number; dashes: readonly number[] | null; core: boolean };

export const lineTypes = {
  solid: { label: 'Liền', width: 1, dashes: null, core: false },
  bold: { label: 'Đậm', width: 1.8, dashes: null, core: false },
  dashed: { label: 'Nét đứt', width: 1, dashes: [2, 3], core: false },
  dotted: { label: 'Chấm tròn', width: 1.2, dashes: [0, 2.6], core: false },
  dashDot: { label: 'Gạch chấm', width: 1, dashes: [2.4, 2.4, 0, 2.4], core: false },
  twoTone: { label: 'Hai màu', width: 1.8, dashes: null, core: true },
} as const satisfies Record<string, LineTypeOption>;

export type LineType = keyof typeof lineTypes;

// How a map is drawn.
export type MapStyle = 'light' | 'dark' | 'satellite';

type Option = {
  id: string;
  label: string;
  // A map or a photo behind the design. Without one, the background is a color or nothing.
  picture: MapStyle | 'photo' | null;
  // The color of the numbers and the logo. Null uses the line color.
  text: string | null;
  // The colors that can be seen on this background, the best one first.
  lines: readonly LineColor[];
};

export const backgrounds = [
  { id: 'map', label: 'Bản đồ', picture: 'light', text: palette.surface, lines: ['orange', 'black', 'red', 'green'] },
  { id: 'darkMap', label: 'Bản đồ tối', picture: 'dark', text: palette.surface, lines: ['brightOrange', 'white', 'yellow'] },
  { id: 'satellite', label: 'Vệ tinh', picture: 'satellite', text: palette.surface, lines: ['white', 'yellow', 'brightOrange'] },
  { id: 'photo', label: 'Ảnh của bạn', picture: 'photo', text: palette.surface, lines: ['white', 'yellow', 'brightOrange', 'orange', 'black'] },
  // Nobody knows what it will lie on, so the user picks one color for all of it.
  { id: 'sticker', label: 'Trong suốt', picture: null, text: null, lines: ['white', 'black', 'orange', 'yellow'] },
  { id: 'blue', label: 'Xanh dương', picture: null, text: palette.surface, lines: ['white', 'yellow', 'brightOrange'] },
  { id: 'orange', label: 'Cam', picture: null, text: palette.surface, lines: ['white', 'black'] },
  { id: 'sunset', label: 'Hoàng hôn', picture: null, text: palette.surface, lines: ['white', 'yellow'] },
  { id: 'night', label: 'Đêm', picture: null, text: palette.surface, lines: ['brightOrange', 'white', 'yellow'] },
  { id: 'river', label: 'Sông', picture: null, text: palette.surface, lines: ['yellow', 'white'] },
  { id: 'black', label: 'Đen', picture: null, text: palette.surface, lines: ['brightOrange', 'white', 'yellow'] },
  { id: 'white', label: 'Trắng', picture: null, text: palette.black, lines: ['orange', 'black', 'red', 'green'] },
] as const satisfies readonly Option[];

export type Background = (typeof backgrounds)[number];

// The look of the map behind the design, or null when there is none.
export function mapStyleOf({ picture }: Background): MapStyle | null {
  return picture === null || picture === 'photo' ? null : picture;
}

// Keeps the chosen color when the background allows it.
export function lineColorOn(background: Background, chosen: LineColor | null): LineColor {
  return background.lines.find((color) => color === chosen) ?? background.lines[0];
}
