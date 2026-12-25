import palette from './palette.json';

export { palette };

// Canva: Walk & Earn Vietnam — Mobile UI, page 13.
export const spacing = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
} as const;

export const radius = {
  input: spacing.md,
  card: 24,
  pill: 26,
} as const;

export const size = {
  control: 52,
  minTouch: 44,
  tabIcon: 22,
  tabBar: 66,
  tabBarWidth: 366,
  contentWidth: 480,
  welcomeImageHeight: 280,
  mapHeight: 320,
  routeLine: 5,
  shareRoute: 240,
} as const;

// Milliseconds.
export const duration = {
  fade: 150,
  move: 250,
  fill: 600,
} as const;

// Separates controls from the map under them.
export const floatingShadow = '0 2px 10px rgba(21, 59, 44, 0.18)';

const font = {
  regular: 'BeVietnamPro_400Regular',
  medium: 'BeVietnamPro_500Medium',
  bold: 'BeVietnamPro_700Bold',
} as const;

export { font };

export const typography = {
  display: { fontFamily: font.bold, fontSize: 64, lineHeight: 76 },
  title: { fontFamily: font.bold, fontSize: 30, lineHeight: 38 },
  welcomeTitle: { fontFamily: font.bold, fontSize: 36, lineHeight: 40, letterSpacing: -0.6 },
  emphasis: { fontFamily: font.bold, fontSize: 18, lineHeight: 22 },
  default: { fontFamily: font.regular, fontSize: 16, lineHeight: 24 },
  small: { fontFamily: font.regular, fontSize: 14, lineHeight: 20 },
  smallBold: { fontFamily: font.medium, fontSize: 14, lineHeight: 20 },
  caption: { fontFamily: font.medium, fontSize: 12, lineHeight: 16 },
} as const;
