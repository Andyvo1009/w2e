import { StyleSheet } from 'react-native';

import { palette, radius, size, spacing, typography } from './tokens';

export const textStyles = StyleSheet.create({
  ...typography,
  ink: { color: palette.ink },
  secondary: { color: palette.secondary },
  accent: { color: palette.accent },
  error: { color: palette.error },
  // Text on a photo or on the accent color.
  onDark: { color: palette.surface },
  center: { textAlign: 'center' },
  end: { textAlign: 'right' },
  // A note with links in the sentence. The tall lines make the links easier to tap.
  legal: { color: palette.secondary, textAlign: 'center', lineHeight: spacing.xl },
  legalLink: { color: palette.ink, lineHeight: spacing.xl, textDecorationLine: 'underline' },
  // Digits keep the same width, so changing numbers do not jump.
  tabular: { fontVariant: ['tabular-nums'] },
});

export const controlStyles = StyleSheet.create({
  button: {
    minHeight: size.control,
    borderRadius: radius.pill,
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
  },
  primary: { backgroundColor: palette.accent },
  secondary: { backgroundColor: palette.fill },
  outline: { backgroundColor: palette.surface, borderWidth: 1, borderColor: palette.googleBorder },
  // A button without a background.
  plain: { minHeight: size.minTouch, paddingVertical: spacing.sm },
  disabled: { backgroundColor: palette.fill },
  pressed: { opacity: 0.65 },
  buttonText: { textAlign: 'center', flexShrink: 1 },
  // Lets a fading label wrap instead of pushing out of its button or title.
  shrink: { flexShrink: 1 },
  appleButton: { height: size.control },
  googleIcon: { width: size.icon, height: size.icon },
  textAction: { justifyContent: 'center', minHeight: size.minTouch, alignSelf: 'flex-start' },
  round: {
    width: size.minTouch,
    height: size.minTouch,
    borderRadius: radius.round,
    backgroundColor: palette.fill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  // Controls that lie on top of a map or a list.
  floating: {
    backgroundColor: palette.surface,
    shadowColor: palette.ink,
    shadowOpacity: 0.12,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
    elevation: 4,
  },
});

// A round button on top of a map, with its name below it.
export const roundStyles = StyleSheet.create({
  button: { flex: 1, alignItems: 'center', gap: spacing.sm },
  circle: { width: size.roundButton, height: size.roundButton, borderRadius: radius.round, alignItems: 'center', justifyContent: 'center' },
  records: { backgroundColor: palette.reached },
  label: { paddingVertical: spacing.xs, paddingHorizontal: spacing.md, borderRadius: radius.pill },
});

const holdRing = 6;

// The ring that closes around a held button.
export const holdStyles = StyleSheet.create({
  center: {
    width: size.roundButton - 2 * holdRing,
    height: size.roundButton - 2 * holdRing,
    borderRadius: radius.round,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: palette.accent,
  },
  whole: { position: 'absolute', top: 0, left: 0, width: size.roundButton, height: size.roundButton },
  half: { position: 'absolute', top: 0, left: 0, width: size.roundButton / 2, height: size.roundButton, overflow: 'hidden' },
  right: { left: size.roundButton / 2 },
  // Puts a whole ring back in place inside the right half.
  fromRight: { left: -size.roundButton / 2 },
  ring: { borderRadius: radius.round, borderWidth: holdRing, borderColor: palette.ink },
});

export const segmentStyles = StyleSheet.create({
  track: { flexDirection: 'row', flexGrow: 1, padding: spacing.xs, borderRadius: radius.pill, backgroundColor: palette.fill },
  scroll: { flexGrow: 0, borderRadius: radius.pill },
  scrollContent: { flexGrow: 1 },
  option: {
    flexGrow: 1,
    minHeight: size.minTouch,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
    borderRadius: radius.card,
    alignItems: 'center',
    justifyContent: 'center',
  },
  // The white pill behind the selected option.
  highlight: { position: 'absolute', top: spacing.xs, bottom: spacing.xs, borderRadius: radius.card, backgroundColor: palette.surface },
});

export const progressStyles = StyleSheet.create({
  track: { height: spacing.sm, borderRadius: radius.round, backgroundColor: palette.track, overflow: 'hidden' },
  trackOnPhoto: { backgroundColor: palette.photoTrack },
  fill: { height: '100%', borderRadius: radius.round, backgroundColor: palette.accent },
  fillOnPhoto: { backgroundColor: palette.reached },
});

// Rows grouped on one white card.
export const groupStyles = StyleSheet.create({
  section: { gap: spacing.sm },
  group: { backgroundColor: palette.surface, borderRadius: radius.card, overflow: 'hidden' },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    minHeight: size.thumbnail,
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.lg,
  },
  divider: {
    position: 'absolute',
    top: 0,
    left: spacing.lg,
    right: 0,
    height: StyleSheet.hairlineWidth,
    backgroundColor: palette.track,
  },
  text: { flex: 1 },
  value: { flexShrink: 1, maxWidth: '50%' },
  fieldLabel: { minWidth: 104 },
  input: {
    ...typography.default,
    // The text field centers a single line by itself.
    lineHeight: undefined,
    flex: 1,
    alignSelf: 'stretch',
    paddingVertical: 0,
    color: palette.ink,
  },
  fieldAction: { width: size.minTouch, height: size.minTouch, marginVertical: -spacing.md, alignItems: 'center', justifyContent: 'center' },
});

export const factStyles = StyleSheet.create({
  fact: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    columnGap: spacing.lg,
    paddingVertical: spacing.md,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: palette.track,
  },
  // Inside a card, where the card already gives the spacing.
  compact: { paddingVertical: 0, borderBottomWidth: 0 },
});

export const sheetStyles = StyleSheet.create({
  root: { flex: 1, justifyContent: 'flex-end' },
  backdrop: { ...StyleSheet.absoluteFill, backgroundColor: palette.scrim },
  sheet: {
    alignSelf: 'center',
    width: '100%',
    maxWidth: size.contentWidth,
    backgroundColor: palette.canvas,
    borderTopLeftRadius: radius.pill,
    borderTopRightRadius: radius.pill,
  },
  // Fills the gap that the keyboard's rounded corners leave under the sheet.
  underlay: { position: 'absolute', top: '100%', left: 0, right: 0, height: spacing.xl * 2, backgroundColor: palette.canvas },
  handle: { alignItems: 'center', paddingTop: spacing.sm, paddingBottom: spacing.lg },
  grabber: { width: 36, height: spacing.sm, borderRadius: radius.round, backgroundColor: palette.track },
  scroll: { flexGrow: 0 },
  content: { gap: spacing.lg, paddingHorizontal: spacing.lg },
});

export const tabStyles = StyleSheet.create({
  bar: {
    position: 'absolute',
    left: 0,
    right: 0,
    flexDirection: 'row',
    justifyContent: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.lg,
  },
  tabs: { flex: 1, maxWidth: 360, height: size.tabBar, flexDirection: 'row', padding: spacing.xs, borderRadius: radius.round },
  tab: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 2, borderRadius: radius.round },
  selected: { backgroundColor: palette.tint },
  record: { width: size.tabBar, height: size.tabBar, backgroundColor: palette.reached },
});
