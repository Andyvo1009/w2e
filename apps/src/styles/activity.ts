import { StyleSheet, type ViewStyle } from 'react-native';

import { palette, radius, size, spacing, typography } from './tokens';

// Canva: Dibo — Mobile UI, page 7.
export const dashboardStyles = StyleSheet.create({
  hero: { backgroundColor: palette.ink },
  heroContent: {
    flexGrow: 1,
    alignSelf: 'center',
    width: '100%',
    maxWidth: size.contentWidth,
    paddingHorizontal: spacing.xl,
    paddingBottom: spacing.xl,
    gap: spacing.xs,
  },
  // Keeps the trail in the middle of the space under the steps.
  heroTrail: { flexGrow: 1, justifyContent: 'center' },
  heroSteps: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'baseline', justifyContent: 'space-between', columnGap: spacing.md },
  steps: { flexShrink: 1 },
  note: { opacity: 0.7 },
  // As tall as the steps, so nothing moves when they arrive.
  stepsLoading: { height: typography.hero.lineHeight, justifyContent: 'center' },
  stepsBlock: { width: 200, height: 52, borderRadius: radius.small },
  syncBlock: { alignSelf: 'center', width: 220, height: spacing.md, marginVertical: spacing.xs },
  pointsLoading: { height: typography.value.lineHeight, justifyContent: 'center' },
  pointsBlock: { width: 72, height: spacing.xl, borderRadius: spacing.sm },
  syncRetry: { alignSelf: 'center' },
  points: { flexDirection: 'row', gap: spacing.lg },
  reward: { gap: spacing.sm },
  rewardHeader: { flexDirection: 'row', gap: spacing.md },
  // The lines of the voucher card, each as tall as its text.
  rewardTitle: { width: '70%', height: spacing.lg, marginVertical: 5 },
  rewardLine: { width: '45%', height: spacing.md, marginVertical: spacing.xs },
  rewardImage: { borderRadius: radius.small },
  rewardBar: { height: spacing.sm },
});

// The winding trail of shoe prints on page 7: 20 prints, left and right in turn.
const printCount = 20;
const printSpacing = 16.4;
const bend = { height: 31, start: 5, length: 20 };

export const trailPrints = Array.from({ length: printCount }, (_, index): ViewStyle => {
  const turn = ((index - bend.start) / bend.length) * 2 * Math.PI;
  const slope = ((bend.height * 2 * Math.PI) / (bend.length * printSpacing)) * Math.sin(turn);
  const left = index % 2 === 0;
  return {
    left: `${(index / (printCount - 1)) * 100}%`,
    top: size.trail / 2 - bend.height * Math.cos(turn) + (left ? -9.5 : 9.5),
    // The left print mirrors the right one.
    transform: [{ rotate: `${Math.atan(slope)}rad` }, { scaleY: left ? -1 : 1 }],
  };
});

const printHeight = size.shoePrint / 2;

export const trailStyles = StyleSheet.create({
  // The first and last print stay inside the margins.
  trail: { height: size.trail, paddingHorizontal: size.shoePrint / 2 },
  prints: { flex: 1 },
  print: { position: 'absolute', width: size.shoePrint, height: printHeight, marginLeft: -size.shoePrint / 2, marginTop: -printHeight / 2 },
  filled: { ...StyleSheet.absoluteFill },
  image: { width: '100%', height: '100%' },
});

// Pages 17 and 18.
export const streakStyles = StyleSheet.create({
  week: { flexDirection: 'row', justifyContent: 'space-between', gap: spacing.sm },
  day: { flex: 1, maxWidth: 40, alignItems: 'center', gap: spacing.sm },
  mark: {
    width: '100%',
    aspectRatio: 1,
    borderRadius: radius.round,
    borderWidth: 2,
    borderColor: palette.fill,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: palette.fill,
  },
  today: { borderColor: palette.accent, backgroundColor: palette.surface },
  reached: { borderColor: palette.reached, backgroundColor: palette.reached },
});

// The step goal picker on pages 4 and 26.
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
