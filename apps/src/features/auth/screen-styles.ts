import { StyleSheet } from 'react-native';

import { Spacing } from '@/constants/theme';

export const authColors = {
  background: '#F8F9F6',
  text: '#18271F',
  muted: '#4D5C55',
  primary: '#174737',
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
  disabled: { opacity: 0.55 },
  link: { color: authColors.primary, paddingVertical: Spacing.two },
});
