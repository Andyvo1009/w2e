import { StyleSheet } from 'react-native';

import { font, palette, radius, size, spacing } from '@/styles/tokens';

// Canva: Walk & Earn Vietnam — Mobile UI, pages 7 and 8.
export const rewardStyles = StyleSheet.create({
  header: { gap: spacing.lg, marginBottom: spacing.sm },
  heading: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm },
  balance: {
    backgroundColor: palette.surface,
    borderRadius: radius.input,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
  },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  chip: {
    minHeight: size.minTouch,
    justifyContent: 'center',
    borderRadius: radius.input,
    paddingHorizontal: spacing.md,
    backgroundColor: palette.surface,
  },
  chipSelected: { backgroundColor: palette.forest },
  chipTextSelected: { color: palette.surface },
  row: { gap: spacing.md },
  tile: { flex: 1, gap: spacing.xs },
  tileImage: { width: '100%', aspectRatio: 165 / 190 },
  tileTitle: { fontFamily: font.bold, marginTop: spacing.xs },
  detailImage: { width: '100%', aspectRatio: 342 / 150 },
  noImage: { backgroundColor: palette.secondaryButton, alignItems: 'center', justifyContent: 'center' },
  soldOut: {
    position: 'absolute',
    top: spacing.sm,
    left: spacing.sm,
    backgroundColor: palette.surface,
    borderRadius: radius.input,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
  },
  centered: { alignItems: 'center', paddingVertical: spacing.xl },
  message: { gap: spacing.md },
  titleBar: { flexDirection: 'row', alignItems: 'center', gap: spacing.lg },
  titleBarText: { flex: 1 },
  fact: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    columnGap: spacing.lg,
    paddingVertical: spacing.md,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: palette.divider,
  },
  factValue: { fontFamily: font.bold },
  track: { height: spacing.sm, borderRadius: radius.pill, backgroundColor: palette.divider, overflow: 'hidden' },
  fill: { height: '100%', borderRadius: radius.pill, backgroundColor: palette.forest },
  eyebrow: { letterSpacing: 1 },
});
