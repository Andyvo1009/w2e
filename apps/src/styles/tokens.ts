import palette from './palette.json';

export { palette };

// Canva: Dibo — Mobile UI, page 29. `reached` marks what is done and the button that records.
export const spacing = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
} as const;

export const radius = {
  small: 12,
  card: 22,
  pill: 26,
  // Fully round, whatever the height.
  round: 999,
} as const;

export const size = {
  control: 52,
  minTouch: 44,
  icon: 22,
  smallIcon: 14,
  recordIcon: 28,
  tabBar: 62,
  thumbnail: 56,
  contentWidth: 480,
  // Width divided by height of the Dibo logo.
  logoRatio: 473 / 240,
  splashLogo: 96,
  shareLogo: 36,
  smallShareLogo: 24,
  welcomeHero: 280,
  homeHero: 320,
  voucherHero: 290,
  map: 270,
  routeLine: 5,
  // The strip at the bottom of a map with the name of its provider, which has to stay visible.
  mapCredit: 30,
  swatch: 48,
  lineSample: 68,
  smallRoute: 36,
  smallRouteLine: 3,
  // Distance between two marks of the step goal ruler.
  rulerStep: 14,
  // One shoe print of the trail on Hôm nay, and the space for the whole trail.
  shoePrint: 32,
  trail: 100,
} as const;

// Milliseconds. A press longer than `press` becomes a hold, which acts after another `hold`.
export const duration = { fade: 150, press: 200, move: 250, sheet: 260, wait: 300, fill: 600, breathe: 800, hold: 800 } as const;

const weight = { regular: '400', bold: '700' } as const;

// No font family, so iOS uses SF Pro and Android uses Roboto.
export const typography = {
  // Only on the shared image.
  poster: { fontWeight: weight.bold, fontSize: 104, lineHeight: 112, letterSpacing: -3 },
  hero: { fontWeight: weight.bold, fontSize: 72, lineHeight: 80, letterSpacing: -1.5 },
  display: { fontWeight: weight.bold, fontSize: 60, lineHeight: 70, letterSpacing: -1 },
  amount: { fontWeight: weight.bold, fontSize: 40, lineHeight: 48 },
  welcomeTitle: { fontWeight: weight.bold, fontSize: 36, lineHeight: 42 },
  title: { fontWeight: weight.bold, fontSize: 32, lineHeight: 38 },
  value: { fontWeight: weight.bold, fontSize: 26, lineHeight: 32 },
  section: { fontWeight: weight.bold, fontSize: 20, lineHeight: 26 },
  headline: { fontWeight: weight.bold, fontSize: 17, lineHeight: 22 },
  default: { fontWeight: weight.regular, fontSize: 17, lineHeight: 22 },
  small: { fontWeight: weight.regular, fontSize: 15, lineHeight: 20 },
  smallBold: { fontWeight: weight.bold, fontSize: 15, lineHeight: 20 },
  caption: { fontWeight: weight.regular, fontSize: 13, lineHeight: 18 },
  tab: { fontWeight: weight.bold, fontSize: 11, lineHeight: 14 },
} as const;
