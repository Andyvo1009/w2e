import { StyleSheet } from 'react-native';

import { palette, radius, size, spacing } from './tokens';

export const recordingStyles = StyleSheet.create({
  loading: { flex: 1, justifyContent: 'center' },
  heading: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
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
  kindSelected: { backgroundColor: palette.surface },
  // Side by side, or stacked when large text does not fit.
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md },
  action: { flexGrow: 1, minWidth: '45%' },
  map: { height: size.mapHeight, borderRadius: radius.card, overflow: 'hidden' },
  mapFill: { flex: 1 },
  liveMap: { flexGrow: 1, minHeight: size.mapHeight, borderRadius: radius.card, overflow: 'hidden' },
  liveMapEmpty: { alignItems: 'center', justifyContent: 'center', gap: spacing.md, backgroundColor: palette.surface },
  recenter: { position: 'absolute', bottom: spacing.md, right: spacing.md, backgroundColor: palette.surface },
  // Lets the live map use the height that is left on the screen.
  fill: { flexGrow: 1 },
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
