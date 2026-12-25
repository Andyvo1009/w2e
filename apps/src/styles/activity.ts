import { StyleSheet } from 'react-native';

import { font, palette, spacing } from './tokens';

// Canva: Walk & Earn Vietnam — Mobile UI, page 3.
const ringSize = 112;
const ringHalf = ringSize / 2;

export const dashboardStyles = StyleSheet.create({
  stepsRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  stepsValue: { color: palette.surface, fontSize: 52, lineHeight: 64 },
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
  sync: { alignItems: 'center' },
  refresh: { alignSelf: 'center' },
  reward: { gap: spacing.sm },
  rewardHeader: { flexDirection: 'row', gap: spacing.lg },
  rewardTitle: { flex: 1, gap: spacing.xs },
  rewardName: { fontFamily: font.bold, fontSize: 18 },
  rewardImage: { width: 72, height: 64 },
  rewardTrack: { marginTop: spacing.sm },
  rewardPoints: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', columnGap: spacing.md },
});
