import { StyleSheet } from 'react-native';

import { palette, size, spacing } from './tokens';

// Canva: Dibo — Mobile UI, page 24.
export const walletStyles = StyleSheet.create({
  transaction: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    minHeight: size.minTouch,
    paddingVertical: spacing.md,
    borderBottomColor: palette.track,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  footer: { minHeight: size.minTouch, alignItems: 'center', justifyContent: 'center', paddingTop: spacing.md },
  footerAction: { alignSelf: 'center' },
});
