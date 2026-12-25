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
