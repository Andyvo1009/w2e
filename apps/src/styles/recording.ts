import { StyleSheet } from 'react-native';

import { palette, radius, size, spacing } from './tokens';

const mapEnd = {
  width: spacing.lg + 2,
  height: spacing.lg + 2,
  borderRadius: radius.round,
  borderWidth: 3,
  borderColor: palette.surface,
} as const;

// Canva: Dibo — Mobile UI, pages 8 to 10.
export const recordingStyles = StyleSheet.create({
  map: { height: size.map, borderRadius: radius.card, overflow: 'hidden', backgroundColor: palette.fill },
  mapFill: { flex: 1 },
  start: { ...mapEnd, backgroundColor: palette.secondary },
  finish: { ...mapEnd, backgroundColor: palette.accent },
  recenter: { position: 'absolute', right: spacing.lg },
  // The map behind the controls before and during a recording.
  liveScreen: { flex: 1, backgroundColor: palette.fill },
  top: { position: 'absolute', left: spacing.lg, right: spacing.lg, flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  status: {
    flexShrink: 1,
    minHeight: size.minTouch,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.lg,
    borderRadius: radius.pill,
  },
  title: { flex: 1, height: size.minTouch },
  signal: { width: 'auto', flexDirection: 'row', gap: spacing.sm, paddingHorizontal: spacing.lg },
  // The controls open upwards out of the start button.
  controls: { position: 'absolute', left: spacing.md, right: spacing.md, alignItems: 'center', gap: spacing.md, transformOrigin: 'bottom' },
  // The numbers of a running recording, side by side.
  strip: { alignSelf: 'stretch', flexDirection: 'row', gap: spacing.sm, paddingVertical: spacing.md, paddingHorizontal: spacing.lg, borderRadius: radius.card },
  short: { alignItems: 'center' },
  // Scrolls when large text does not fit above the button.
  note: { flexShrink: 1, borderRadius: radius.card },
  noteContent: { paddingVertical: spacing.md, paddingHorizontal: spacing.lg },
  points: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.lg,
    borderRadius: radius.pill,
  },
  // Round, and wider only when large text needs it.
  startButton: {
    minWidth: size.startButton,
    minHeight: size.startButton,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.md,
    borderRadius: radius.round,
    backgroundColor: palette.reached,
  },
  stats: { flexDirection: 'row', gap: spacing.lg },
  actions: { alignSelf: 'stretch', flexDirection: 'row', gap: spacing.md },
});

// The shared image has one size on every phone. The preview only scales it down.
export const shareCard = { width: 360, height: 450 } as const;

// The part of the framed design that the map or photo fills. The numbers are below it.
export const framedPicture = { width: shareCard.width, height: 372 } as const;

// The square that each design gives to the route, and the width of its line. A map is placed so
// that its streets lie under the route.
export const shareRoutes = {
  strip: { left: 56, top: 74, side: 248, line: 4.5 },
  framed: { left: 60, top: 54, side: 240, line: 4.5 },
  corner: { left: 220, top: 286, side: 112, line: 3.5 },
  minimal: { left: 40, top: 48, side: 280, line: 4.5 },
  route: { left: 69, top: 78, side: 222, line: 5 },
  stats: { left: 117, top: 236, side: 126, line: 4 },
  number: { left: 176, top: 246, side: 160, line: 5 },
} as const;

// The edge that keeps the route apart from a map or a photo, as a part of the line width.
export const shareLineEdge = 0.5;

// The colors of each background, from top to bottom.
export const shareColors = {
  blue: [palette.accent],
  orange: [palette.orange],
  sunset: [palette.sunset, palette.orange],
  night: [palette.night, palette.dusk],
  river: [palette.river, palette.leaf],
  black: [palette.black],
  white: [palette.surface],
} as const;

function fill([top, bottom = top]: readonly string[]) {
  return { backgroundColor: top, experimental_backgroundImage: `linear-gradient(to bottom, ${top}, ${bottom})` };
}

export const shareFills = StyleSheet.create({
  blue: fill(shareColors.blue),
  orange: fill(shareColors.orange),
  sunset: fill(shareColors.sunset),
  night: fill(shareColors.night),
  river: fill(shareColors.river),
  black: fill(shareColors.black),
  white: fill(shareColors.white),
  map: { backgroundColor: palette.fill },
  darkMap: { backgroundColor: palette.night },
  satellite: { backgroundColor: palette.leaf },
  photo: { backgroundColor: palette.fill },
  // Nothing, so the image stays transparent.
  sticker: {},
});

// Darkens a photo behind the text of each design, and leaves the route clear.
export const shareShades = StyleSheet.create({
  strip: { experimental_backgroundImage: 'linear-gradient(to bottom, rgba(0, 0, 0, 0.5) 0%, transparent 18%, transparent 74%, rgba(0, 0, 0, 0.7) 86%)' },
  // Its text is not on the picture.
  framed: {},
  corner: { experimental_backgroundImage: 'linear-gradient(to bottom, transparent 56%, rgba(0, 0, 0, 0.7) 72%)' },
  minimal: { experimental_backgroundImage: 'linear-gradient(to bottom, transparent 80%, rgba(0, 0, 0, 0.7) 91%)' },
  route: { experimental_backgroundImage: 'linear-gradient(to bottom, rgba(0, 0, 0, 0.6) 0%, transparent 22%, transparent 62%, rgba(0, 0, 0, 0.75) 76%)' },
  stats: { experimental_backgroundImage: 'linear-gradient(to bottom, rgba(0, 0, 0, 0.7) 46%, transparent 56%, transparent 80%, rgba(0, 0, 0, 0.7) 90%)' },
  number: { experimental_backgroundImage: 'linear-gradient(to bottom, rgba(0, 0, 0, 0.7) 42%, transparent 56%), linear-gradient(to right, rgba(0, 0, 0, 0.7) 36%, transparent 52%)' },
});

// Pages 11 to 15.
export const shareStyles = StyleSheet.create({
  // Covers the padding of the screen, because its rows scroll to the edges.
  designer: { flex: 1, marginHorizontal: -spacing.lg, marginBottom: -spacing.lg },
  // Reaches the edges of the screen, so the designs beside the chosen one can be seen.
  designs: { flexGrow: 0, marginHorizontal: -spacing.lg },
  designList: { gap: spacing.md },
  preview: { borderRadius: radius.card, overflow: 'hidden' },
  // Shows through a transparent image.
  checkers: {
    ...StyleSheet.absoluteFill,
    backgroundColor: palette.secondary,
    experimental_backgroundImage: `linear-gradient(45deg, ${palette.checker} 25%, transparent 25%, transparent 75%, ${palette.checker} 75%), linear-gradient(45deg, ${palette.checker} 25%, transparent 25%, transparent 75%, ${palette.checker} 75%)`,
    experimental_backgroundSize: '24px 24px',
    experimental_backgroundPosition: '0px 0px, 12px 12px',
  },
  scaled: { ...shareCard, transformOrigin: 'top left' },
  card: { ...shareCard, overflow: 'hidden' },
  cover: { ...StyleSheet.absoluteFill },
  coverCenter: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center' },
  logo: { height: size.shareLogo, aspectRatio: size.logoRatio },
  smallLogo: { height: size.smallShareLogo, aspectRatio: size.logoRatio },
  route: { position: 'absolute' },
  stroke: { position: 'absolute', borderRadius: radius.round },
  // On the whole edge at once, so its pieces do not add up where they meet.
  darkEdge: { opacity: 0.55 },
  // The text of a design, over the whole image.
  text: { ...StyleSheet.absoluteFill, padding: spacing.xl, justifyContent: 'space-between' },
  // A map keeps its own colors, so its text lies on dark panels above the name of the provider.
  textOnMap: { padding: spacing.md, paddingBottom: size.mapCredit },
  panel: { padding: spacing.md, borderRadius: radius.card, backgroundColor: palette.mapPanel },
  logoPanel: { alignSelf: 'flex-start', padding: spacing.sm, paddingHorizontal: spacing.md, borderRadius: radius.card, backgroundColor: palette.mapPanel },
  centered: { alignItems: 'center' },
  middle: { alignSelf: 'center' },
  stats: { gap: spacing.md },
  stat: { flexShrink: 1 },
  // Numbers side by side.
  strip: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.md },
  bottom: { justifyContent: 'flex-end' },
  cornerText: { alignSelf: 'flex-start', gap: spacing.xs },
  framed: { ...framedPicture, overflow: 'hidden' },
  frame: { flex: 1, paddingHorizontal: spacing.xl, justifyContent: 'center' },
  // A transparent image has no frame to write on.
  frameFill: { backgroundColor: palette.surface },
  // Keeps the text beside the route of the big number design.
  besideRoute: { maxWidth: shareRoutes.number.left - spacing.xl - spacing.sm },
  swatchList: { flexGrow: 0, marginHorizontal: -spacing.lg },
  swatchContent: { gap: spacing.xs, paddingHorizontal: spacing.lg },
  option: { minWidth: size.swatch + spacing.lg, alignItems: 'center', gap: spacing.xs },
  ring: { padding: 3, borderWidth: 2, borderColor: 'transparent', borderRadius: radius.round },
  ringChosen: { borderColor: palette.ink },
  // Wide enough to show how a line is drawn.
  lineSample: { width: size.lineSample, backgroundColor: palette.surface },
  swatch: {
    width: size.swatch - 10,
    height: size.swatch - 10,
    borderRadius: radius.round,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: palette.secondary,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
});

// Page 16.
export const historyStyles = StyleSheet.create({
  week: { padding: spacing.xl - spacing.xs, gap: spacing.xs },
  bars: { flexDirection: 'row', justifyContent: 'space-between', gap: spacing.md, marginTop: spacing.md },
  day: { flex: 1, maxWidth: 40, alignItems: 'center', gap: spacing.sm },
  bar: { width: '100%', height: 64, borderRadius: spacing.sm, overflow: 'hidden', justifyContent: 'flex-end', backgroundColor: palette.canvas },
  barFill: { borderRadius: spacing.sm, backgroundColor: palette.track },
  barToday: { backgroundColor: palette.reached },
  activity: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    marginBottom: spacing.md,
    padding: spacing.md,
    borderRadius: radius.card,
    backgroundColor: palette.surface,
  },
  route: {
    width: size.thumbnail,
    height: size.thumbnail,
    borderRadius: radius.small,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: palette.fill,
  },
});
