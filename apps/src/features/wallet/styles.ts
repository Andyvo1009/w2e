import { StyleSheet } from 'react-native';

import { palette, size, spacing } from '@/styles/tokens';

export const walletStyles = StyleSheet.create({
  // Rows draw their own spacing and dividers.
  list: { gap: 0 },
  header: { gap: spacing.lg, paddingBottom: spacing.sm },
  balance: { backgroundColor: palette.forest },
  onForest: { color: palette.surface },
  onForestMuted: { color: palette.forestText },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingVertical: spacing.md,
    borderBottomColor: palette.divider,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  rowCopy: { flex: 1 },
  rowAmount: { alignItems: 'flex-end' },
  message: { gap: spacing.md },
  footer: { minHeight: size.minTouch, alignItems: 'center', justifyContent: 'center', paddingTop: spacing.md },
  footerAction: { alignSelf: 'center' },
  loading: { alignItems: 'center', paddingVertical: spacing.xl * 2 },
});
