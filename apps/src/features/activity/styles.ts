import { StyleSheet } from 'react-native';

import { font, palette, radius, size, spacing } from '@/styles/tokens';

// Canva: Walk & Earn Vietnam — Mobile UI, page 3.
const ringSize = 112;
const ringHalf = ringSize / 2;

export const dashboardStyles = StyleSheet.create({
  steps: { backgroundColor: palette.forest, gap: spacing.md },
  stepsRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  stepsCount: { flex: 1 },
  stepsValue: { color: palette.surface, fontSize: 52, lineHeight: 64 },
  onForest: { color: palette.surface },
  onForestMuted: { color: palette.forestText },
  onForestAction: { color: palette.lime },
  ring: { width: ringSize, height: ringSize, alignItems: 'center', justifyContent: 'center' },
  ringCircle: {
    position: 'absolute',
    top: 0,
    left: 0,
    width: ringSize,
    height: ringSize,
    borderRadius: ringHalf,
    borderWidth: 9,
  },
  ringTrack: { borderColor: palette.forestTrack },
  ringFill: { borderColor: palette.lime },
  ringHalf: { position: 'absolute', top: 0, width: ringHalf, height: ringSize, overflow: 'hidden' },
  ringLeft: { left: 0 },
  ringRight: { left: ringHalf },
  ringBox: { position: 'absolute', top: 0, left: 0, width: ringSize, height: ringSize },
  ringBoxRight: { left: -ringHalf },
  ringValue: { color: palette.surface, fontSize: 26, lineHeight: 32 },
  pointsRow: { flexDirection: 'row', gap: spacing.lg },
  points: { flex: 1 },
  sync: { alignItems: 'center' },
  refresh: { alignSelf: 'center' },
  reward: { gap: spacing.sm },
  rewardHeader: { flexDirection: 'row', gap: spacing.lg },
  rewardTitle: { flex: 1, gap: spacing.xs },
  eyebrow: { letterSpacing: 1 },
  rewardName: { fontFamily: font.bold, fontSize: 18 },
  rewardImage: { width: 72, height: 64 },
  rewardTrack: {
    height: spacing.sm,
    borderRadius: radius.pill,
    backgroundColor: palette.divider,
    overflow: 'hidden',
    marginTop: spacing.sm,
  },
  rewardFill: { height: '100%', borderRadius: radius.pill, backgroundColor: palette.forest },
  rewardPoints: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', columnGap: spacing.md },
  message: { gap: spacing.md },
  loading: { alignItems: 'center', paddingVertical: spacing.xl * 2 },
  sample: { gap: spacing.sm, marginTop: spacing.lg },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  chip: { minHeight: size.minTouch, justifyContent: 'center', borderRadius: radius.pill, paddingHorizontal: spacing.lg },
});
