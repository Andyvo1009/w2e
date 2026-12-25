import { StyleSheet } from 'react-native';

import { palette, radius, size, spacing } from '@/styles/tokens';

export const recordingStyles = StyleSheet.create({
  loading: { flex: 1, justifyContent: 'center' },
  timer: { backgroundColor: palette.forest, gap: spacing.md },
  onForest: { color: palette.surface, fontVariant: ['tabular-nums'] },
  onForestMuted: { color: palette.forestText },
  kinds: { flexDirection: 'row', gap: spacing.md },
  kind: { flex: 1 },
  card: { gap: spacing.md },
  map: { height: size.mapHeight, borderRadius: radius.card, overflow: 'hidden' },
  mapFill: { flex: 1 },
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
  stat: { flex: 1 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    minHeight: size.minTouch,
    paddingVertical: spacing.md,
    borderBottomColor: palette.divider,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  rowCopy: { flex: 1 },
  rowValues: { alignItems: 'flex-end' },
  list: { gap: 0 },
  listHeader: { gap: spacing.lg, paddingBottom: spacing.sm },
});
