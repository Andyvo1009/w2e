import { StyleSheet } from 'react-native';

import { palette, radius, size, spacing } from './tokens';

// Canva: Walk & Earn Vietnam — Mobile UI, pages 15 to 19.
export const rewardStyles = StyleSheet.create({
  image: { position: 'absolute', inset: 0 },
  noImage: { backgroundColor: palette.fill, alignItems: 'center', justifyContent: 'center' },
  expired: { opacity: 0.6 },
  hero: { height: size.voucherHero, marginBottom: spacing.lg, justifyContent: 'flex-end' },
  heroText: { padding: spacing.lg, gap: spacing.xs },
  soldOut: {
    position: 'absolute',
    top: spacing.md,
    left: spacing.md,
    backgroundColor: palette.surface,
    borderRadius: radius.small,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
  },
  // The rows after the first voucher form one card.
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, padding: spacing.md, paddingLeft: spacing.lg, backgroundColor: palette.surface },
  rowFirst: { borderTopLeftRadius: radius.card, borderTopRightRadius: radius.card },
  rowLast: { borderBottomLeftRadius: radius.card, borderBottomRightRadius: radius.card },
  // Keeps the row still when its checkmark appears.
  choice: { width: size.smallIcon },
  rowDivider: {
    position: 'absolute',
    top: 0,
    left: spacing.lg + size.thumbnail + spacing.md,
    right: 0,
    height: StyleSheet.hairlineWidth,
    backgroundColor: palette.track,
  },
  detailImage: { width: '100%', aspectRatio: 358 / 230 },
  owned: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, padding: spacing.md, borderRadius: radius.card, backgroundColor: palette.surface },
  success: { alignItems: 'center', gap: spacing.sm },
  successMark: { width: 64, height: 64, borderRadius: radius.round, alignItems: 'center', justifyContent: 'center', backgroundColor: palette.accent },
  code: { letterSpacing: 1 },
});
