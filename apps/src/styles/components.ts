import { StyleSheet } from 'react-native';

import { palette, radius, size, spacing, typography } from './tokens';

export const textStyles = StyleSheet.create({
  ...typography,
  forest: { color: palette.forest },
  secondary: { color: palette.secondaryText },
  error: { color: palette.error },
  // Text on forest-green surfaces.
  onForest: { color: palette.surface },
  onForestMuted: { color: palette.forestText },
  accent: { color: palette.lime },
  eyebrow: { letterSpacing: 1 },
  // Digits keep the same width, so changing numbers do not jump.
  tabular: { fontVariant: ['tabular-nums'] },
});

export const controlStyles = StyleSheet.create({
  button: {
    minHeight: size.control,
    borderRadius: radius.pill,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
  },
  primary: { backgroundColor: palette.lime },
  secondary: { backgroundColor: palette.secondaryButton },
  disabled: { backgroundColor: palette.backControl },
  pressed: { opacity: 0.65 },
  buttonText: { textAlign: 'center' },
  google: {
    backgroundColor: palette.surface,
    borderWidth: 1,
    borderColor: palette.googleBorder,
    flexDirection: 'row',
    gap: spacing.md,
  },
  googleText: { color: palette.googleText, flexShrink: 1 },
  googleIcon: { width: typography.small.lineHeight, height: typography.small.lineHeight },
  input: {
    ...typography.default,
    minHeight: size.control,
    borderRadius: radius.input,
    borderWidth: 1,
    borderColor: palette.divider,
    backgroundColor: palette.surface,
    color: palette.forest,
    paddingHorizontal: spacing.lg,
  },
  passwordRow: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: size.control,
    borderRadius: radius.input,
    borderWidth: 1,
    borderColor: palette.divider,
    backgroundColor: palette.surface,
  },
  passwordInput: {
    ...typography.default,
    flex: 1,
    minHeight: size.control,
    paddingHorizontal: spacing.lg,
    color: palette.forest,
  },
  passwordVisibility: {
    width: size.minTouch,
    minHeight: size.minTouch,
    alignItems: 'center',
    justifyContent: 'center',
  },
  textAction: { justifyContent: 'center', minHeight: size.minTouch, alignSelf: 'flex-start' },
  back: {
    width: size.minTouch,
    height: size.minTouch,
    borderRadius: radius.pill,
    backgroundColor: palette.backControl,
    alignSelf: 'flex-start',
    alignItems: 'center',
    justifyContent: 'center',
  },
});

export const tabStyles = StyleSheet.create({
  bar: {
    backgroundColor: palette.surface,
    alignSelf: 'center',
    width: '100%',
    maxWidth: size.tabBarWidth,
    borderTopWidth: 0,
    borderTopLeftRadius: radius.card,
    borderTopRightRadius: radius.card,
    elevation: 0,
    paddingHorizontal: spacing.xs,
    paddingTop: spacing.xs,
  },
  item: { borderRadius: radius.pill, overflow: 'hidden' },
  label: typography.caption,
});
