import { StyleSheet } from 'react-native';

import { size, spacing } from './tokens';

export const walletStyles = StyleSheet.create({
  footer: { minHeight: size.minTouch, alignItems: 'center', justifyContent: 'center', paddingTop: spacing.md },
  footerAction: { alignSelf: 'center' },
});
