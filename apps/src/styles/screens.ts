import { StyleSheet } from 'react-native';

import { palette, radius, size, spacing } from './tokens';

export const screenStyles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: palette.canvas },
  content: {
    alignSelf: 'center',
    width: '100%',
    maxWidth: size.contentWidth,
    padding: spacing.lg,
    gap: spacing.lg,
  },
  // Lets a button at the end of the content reach the bottom of the screen.
  fill: { flexGrow: 1 },
  bottom: { flexGrow: 1, justifyContent: 'flex-end', gap: spacing.sm },
  // Actions that stay above the keyboard.
  footer: { alignSelf: 'center', width: '100%', maxWidth: size.contentWidth, paddingHorizontal: spacing.lg, paddingBottom: spacing.lg },
  // Several actions below a list that scrolls behind them.
  actions: { paddingTop: spacing.sm, gap: spacing.xs },
  flex: { flex: 1 },
  tight: { gap: spacing.xs },
  spaced: { gap: spacing.md },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  spread: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', columnGap: spacing.md },
  titleBar: { flexDirection: 'row', alignItems: 'center', gap: spacing.lg },
  card: { backgroundColor: palette.surface, borderRadius: radius.card, padding: spacing.lg, gap: spacing.xs },
  divider: { height: StyleSheet.hairlineWidth, backgroundColor: palette.track, marginVertical: spacing.sm },
  loading: { alignItems: 'center', justifyContent: 'center', paddingVertical: spacing.xl * 2 },
  thumbnail: { width: size.thumbnail, height: size.thumbnail },
  // Lists whose rows draw their own spacing and dividers.
  list: { gap: 0 },
  listHeader: { gap: spacing.lg, paddingBottom: spacing.sm },
  // Extra space above the message that stands in for the rows of an empty list.
  emptyListHeader: { paddingBottom: spacing.sm },
  // Covers the content that scrolls behind the clock once the photo is gone.
  statusBar: { position: 'absolute', top: 0, left: 0, right: 0, backgroundColor: palette.canvas },
  heroShade: {
    ...StyleSheet.absoluteFill,
    experimental_backgroundImage: `linear-gradient(to bottom, transparent 35%, rgba(0, 0, 0, 0.72) 100%)`,
  },
  welcomeImage: { alignSelf: 'center', width: '100%' },
  splash: {
    ...StyleSheet.absoluteFill,
    backgroundColor: palette.canvas,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 1,
  },
  splashContent: { alignItems: 'center' },
  // As tall as the logo on the native splash screen, so the shoe print keeps its size.
  splashLogo: { height: size.splashLogo, aspectRatio: size.logoRatio },
  // Outside the layout, so the logo stays in the middle of the screen.
  splashSpinner: { position: 'absolute', top: '100%', marginTop: spacing.lg },
});
