import { StyleSheet } from 'react-native';

import { palette, spacing } from '@/styles/tokens';

export const recordingStyles = StyleSheet.create({
  loading: { flex: 1, justifyContent: 'center' },
  timer: { backgroundColor: palette.forest, gap: spacing.md },
  onForest: { color: palette.surface, fontVariant: ['tabular-nums'] },
  onForestMuted: { color: palette.forestText },
  kinds: { flexDirection: 'row', gap: spacing.md },
  kind: { flex: 1 },
  card: { gap: spacing.md },
});
