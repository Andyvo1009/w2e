import { StyleSheet } from 'react-native';

import { palette, radius, size, spacing, typography } from './tokens';

// Canva: Walk & Earn Vietnam — Mobile UI, pages 3, 5 and 21 to 23.
export const accountStyles = StyleSheet.create({
  profile: { flexDirection: 'row', alignItems: 'center', gap: spacing.lg },
  avatar: { width: size.thumbnail, height: size.thumbnail, borderRadius: radius.round, alignItems: 'center', justifyContent: 'center', backgroundColor: palette.ink },
  nameInput: { ...typography.title, lineHeight: undefined, color: palette.ink, paddingVertical: spacing.sm },
  promise: { flexDirection: 'row', gap: spacing.md },
  promiseMark: { width: spacing.xl, height: spacing.xl, borderRadius: radius.round, alignItems: 'center', justifyContent: 'center', backgroundColor: palette.fill },
  promiseKept: { backgroundColor: palette.accent },
});
