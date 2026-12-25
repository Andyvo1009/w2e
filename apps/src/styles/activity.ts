import { StyleSheet } from 'react-native';

import { palette, radius, size, spacing } from './tokens';

// Canva: Walk & Earn Vietnam — Mobile UI, page 7.
export const dashboardStyles = StyleSheet.create({
  hero: { justifyContent: 'flex-end', backgroundColor: palette.ink },
  heroImage: { ...StyleSheet.absoluteFill },
  heroContent: {
    alignSelf: 'center',
    width: '100%',
    maxWidth: size.contentWidth,
    paddingHorizontal: spacing.xl,
    paddingBottom: spacing.lg,
    gap: spacing.xs,
  },
  heroSteps: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'baseline', justifyContent: 'space-between', columnGap: spacing.md },
  steps: { flexShrink: 1 },
  loading: { alignSelf: 'flex-start', height: size.tabBar },
  syncRetry: { alignSelf: 'center' },
  points: { flexDirection: 'row', gap: spacing.lg },
  reward: { gap: spacing.sm },
  rewardHeader: { flexDirection: 'row', gap: spacing.md },
});

// The step goal picker on pages 4 and 22.
export const goalStyles = StyleSheet.create({
  picker: { gap: spacing.lg },
  amount: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm },
  step: { width: size.control, height: size.control, backgroundColor: palette.surface },
  ruler: { marginHorizontal: -spacing.lg, height: 72 },
  marks: { alignItems: 'flex-start', paddingTop: spacing.sm },
  mark: { width: size.rulerStep, alignItems: 'center' },
  line: { width: 2, height: 20, borderRadius: radius.round, backgroundColor: palette.track },
  majorLine: { height: 36, backgroundColor: palette.secondary },
  // Wider than its mark, so the number fits on one line.
  label: { position: 'absolute', top: 40, width: 72, textAlign: 'center' },
  pointer: { position: 'absolute', top: 0, alignSelf: 'center', width: 4, height: 52, borderRadius: radius.round, backgroundColor: palette.accent },
});
