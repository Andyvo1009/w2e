import { StyleSheet } from 'react-native';

import { floatingShadow, palette, radius, size, spacing } from './tokens';

export const recordingStyles = StyleSheet.create({
  loading: { flex: 1, justifyContent: 'center' },
  overlay: { ...StyleSheet.absoluteFill, justifyContent: 'space-between', gap: spacing.lg, paddingHorizontal: spacing.lg },
  topBar: { flexDirection: 'row', justifyContent: 'space-between', gap: spacing.md },
  floating: { backgroundColor: palette.surface, boxShadow: floatingShadow },
  titlePill: { flexShrink: 1, minHeight: size.minTouch, justifyContent: 'center', paddingHorizontal: spacing.lg, borderRadius: radius.pill, overflow: 'hidden' },
  signal: { width: size.minTouch, height: size.minTouch, alignItems: 'center', justifyContent: 'center', borderRadius: radius.pill },
  panel: { flexShrink: 1, alignSelf: 'center', width: '100%', maxWidth: size.contentWidth, borderRadius: radius.card, overflow: 'hidden' },
  // The panel clips instead, so old content is not cut off while the panel is still shrinking.
  panelScroll: { overflow: 'visible' },
  panelContent: { gap: spacing.lg, padding: spacing.lg },
  kinds: { flexDirection: 'row', padding: spacing.xs, borderRadius: radius.pill, backgroundColor: palette.secondaryButton },
  kind: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
    minHeight: size.minTouch,
    borderRadius: radius.pill,
  },
  kindTrack: { position: 'absolute', top: spacing.xs, right: spacing.xs, bottom: spacing.xs, left: spacing.xs },
  kindHighlight: { position: 'absolute', top: 0, bottom: 0, left: 0, width: '50%', borderRadius: radius.pill, backgroundColor: palette.surface },
  kindHighlightEnd: { left: '50%' },
  // Side by side, or stacked when large text does not fit.
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md },
  action: { flexGrow: 1, minWidth: '45%' },
  map: { height: size.mapHeight, borderRadius: radius.card, overflow: 'hidden' },
  liveMap: { ...StyleSheet.absoluteFill },
  mapFill: { flex: 1 },
  recenter: { position: 'absolute', right: spacing.lg },
  noMap: { minHeight: size.mapHeight / 2, justifyContent: 'center' },
  routeEnd: {
    width: spacing.lg,
    height: spacing.lg,
    borderRadius: radius.pill,
    borderWidth: spacing.xs,
    borderColor: palette.surface,
  },
  start: { backgroundColor: palette.secondaryText },
  finish: { backgroundColor: palette.forest },
  stats: { flexDirection: 'row', gap: spacing.lg },
  shareFrame: { borderRadius: radius.card, overflow: 'hidden' },
  shareCard: { backgroundColor: palette.forest, padding: spacing.xl, gap: spacing.lg },
  shareRoute: { width: size.shareRoute, height: size.shareRoute, alignSelf: 'center' },
  shareStroke: { position: 'absolute', borderRadius: radius.pill, backgroundColor: palette.lime },
  shareOption: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
});
