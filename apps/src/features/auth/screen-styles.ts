import { StyleSheet } from 'react-native';

import { BrandColors, Spacing } from '@/constants/theme';

export const authColors = {
  background: BrandColors.background,
  text: BrandColors.ink,
  muted: BrandColors.muted,
  primary: BrandColors.green,
  onPrimary: '#FFFFFF',
  error: '#912D26',
};

export const authStyles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: authColors.background },
  content: {
    alignSelf: 'center',
    flexGrow: 1,
    width: '100%',
    maxWidth: 440,
    justifyContent: 'center',
    gap: Spacing.three,
    padding: Spacing.four,
  },
  brand: { color: authColors.primary, fontSize: 23, lineHeight: 30, fontWeight: '700' },
  heading: { color: authColors.text, fontSize: 34, lineHeight: 42, fontWeight: '700' },
  description: { color: authColors.muted },
  error: { color: authColors.error },
  button: {
    minHeight: 52,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: authColors.primary,
    borderRadius: 12,
    padding: Spacing.three,
  },
  buttonText: { color: authColors.onPrimary, textAlign: 'center' },
  googleButton: {
    flexDirection: 'row',
    gap: 12,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#747775',
  },
  googleIcon: { width: 20, height: 20 },
  googleText: { color: '#1F1F1F', textAlign: 'center', flexShrink: 1 },
  emailButton: {
    backgroundColor: authColors.background,
    borderWidth: 1,
    borderColor: BrandColors.border,
  },
  emailButtonText: { color: authColors.primary, textAlign: 'center' },
  emailPressed: { backgroundColor: BrandColors.lime, borderColor: BrandColors.lime },
  emailDisabled: { backgroundColor: BrandColors.mutedSurface, borderColor: BrandColors.mutedSurface },
  emailDisabledText: { color: authColors.muted },
  disabled: { opacity: 0.55 },
  link: { color: authColors.primary, paddingVertical: Spacing.two },
  input: {
    minHeight: 52,
    borderWidth: 1,
    borderColor: BrandColors.border,
    borderRadius: 12,
    paddingHorizontal: Spacing.three,
    color: authColors.text,
    fontSize: 16,
  },
});
