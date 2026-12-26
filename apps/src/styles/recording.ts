import { StyleSheet } from 'react-native';

import { palette, radius, size, spacing } from './tokens';

const mapEnd = {
  width: spacing.lg + 2,
  height: spacing.lg + 2,
  borderRadius: radius.round,
  borderWidth: 3,
  borderColor: palette.surface,
} as const;

// Canva: Walk & Earn Vietnam — Mobile UI, pages 8 to 10.
export const recordingStyles = StyleSheet.create({
  map: { height: size.map, borderRadius: radius.card, overflow: 'hidden', backgroundColor: palette.fill },
  mapFill: { flex: 1 },
  mapEmpty: { alignItems: 'center', justifyContent: 'center', padding: spacing.lg, gap: spacing.sm },
  start: { ...mapEnd, backgroundColor: palette.secondary },
  finish: { ...mapEnd, backgroundColor: palette.accent },
  recenter: { position: 'absolute', right: spacing.lg },
  // The map behind the controls during a recording.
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
  dot: { width: 10, height: 10, borderRadius: radius.round, backgroundColor: palette.accent },
  dotPaused: { backgroundColor: palette.secondary },
  panel: {
    position: 'absolute',
    left: spacing.md,
    right: spacing.md,
    borderRadius: radius.pill,
  },
  panelContent: { padding: spacing.lg, gap: spacing.md },
  stats: { flexDirection: 'row', gap: spacing.lg },
  // Side by side, or stacked when large text does not fit.
  actions: { flexDirection: 'row', gap: spacing.md },
  // Equal widths, so a button keeps its size when its label changes. Large text wraps inside it.
  action: { flex: 1 },
});

// Page 11.
export const shareStyles = StyleSheet.create({
  frame: { borderRadius: radius.card, overflow: 'hidden' },
  card: { backgroundColor: palette.accent, padding: spacing.xl, gap: spacing.xl },
  logo: { height: size.shareLogo, aspectRatio: size.logoRatio },
  route: { alignSelf: 'center' },
  stroke: { position: 'absolute', borderRadius: radius.round },
});

// Page 12.
export const historyStyles = StyleSheet.create({
  week: { padding: spacing.xl - spacing.xs, gap: spacing.xs },
  bars: { flexDirection: 'row', justifyContent: 'space-between', gap: spacing.md, marginTop: spacing.md },
  day: { flex: 1, maxWidth: 40, alignItems: 'center', gap: spacing.sm },
  bar: { width: '100%', height: 64, borderRadius: spacing.sm, overflow: 'hidden', justifyContent: 'flex-end', backgroundColor: palette.canvas },
  barFill: { borderRadius: spacing.sm, backgroundColor: palette.track },
  barToday: { backgroundColor: palette.accent },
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
