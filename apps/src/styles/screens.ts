import { StyleSheet } from 'react-native';

import { palette, radius, size, spacing } from './tokens';

export const screenStyles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: palette.canvas },
  content: {
    alignSelf: 'center',
    width: '100%',
    maxWidth: size.contentWidth,
    padding: spacing.xl,
    gap: spacing.lg,
  },
  welcomeImage: {
    alignSelf: 'center',
    width: '100%',
    maxWidth: size.contentWidth,
  },
  welcomeIntro: { gap: spacing.md },
  welcomeActions: { gap: spacing.md },
  voucherPreview: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    borderRadius: radius.card,
    backgroundColor: palette.surface,
  },
  voucherImage: { width: size.control, height: size.control },
  voucherCopy: { flex: 1, gap: spacing.xs },
  card: { backgroundColor: palette.surface, borderRadius: radius.card, padding: spacing.xl, gap: spacing.xs },
  // Added to `card` for a green card, a wider gap, or a loading state.
  forest: { backgroundColor: palette.forest },
  spaced: { gap: spacing.md },
  loadingCard: { alignItems: 'center', paddingVertical: spacing.xl * 2 },
  // Lists whose rows draw their own spacing and dividers.
  list: { gap: 0 },
  listHeader: { gap: spacing.lg, paddingBottom: spacing.sm },
  listRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    minHeight: size.minTouch,
    paddingVertical: spacing.md,
    borderBottomColor: palette.divider,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  flex: { flex: 1 },
  rowEnd: { alignItems: 'flex-end' },
  progressTrack: { height: spacing.sm, borderRadius: radius.pill, backgroundColor: palette.divider, overflow: 'hidden' },
  progressFill: { height: '100%', borderRadius: radius.pill, backgroundColor: palette.forest },
  field: { gap: spacing.sm },
  formHeading: { gap: spacing.sm, marginBottom: spacing.sm },
  separator: { borderBottomColor: palette.divider, borderBottomWidth: StyleSheet.hairlineWidth, paddingBottom: spacing.lg },
  splash: {
    ...StyleSheet.absoluteFill,
    backgroundColor: palette.canvas,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 1,
  },
  splashContent: { alignItems: 'center', gap: spacing.lg },
});
