import { shareColors } from '@/styles/recording';

import { backgrounds, lineColorOn, lineColors } from '../share-options';

// The contrast ratio of WCAG 2.
function contrast(a: string, b: string) {
  const luminance = (color: string) => [1, 3, 5]
    .map((at) => parseInt(color.slice(at, at + 2), 16) / 255)
    .map((part) => part <= 0.04045 ? part / 12.92 : ((part + 0.055) / 1.055) ** 2.4)
    .reduce((sum, part, index) => sum + part * [0.2126, 0.7152, 0.0722][index], 0);
  const [dark, light] = [luminance(a), luminance(b)].sort((x, y) => x - y);
  return (light + 0.05) / (dark + 0.05);
}

const colored = backgrounds.flatMap((background) => background.id in shareColors
  ? [{ ...background, stops: shareColors[background.id as keyof typeof shareColors] }]
  : []);

test.each(colored)('$id keeps its text and every line color readable', ({ stops, text, lines }) => {
  for (const stop of stops) {
    expect(contrast(stop, text!)).toBeGreaterThanOrEqual(4.5);
    for (const line of lines) expect(contrast(stop, lineColors[line].color)).toBeGreaterThanOrEqual(3);
  }
});

test.each(Object.values(lineColors))('$label stands out from its edge on a map or a photo', ({ color, edge }) => {
  expect(contrast(edge === 'dark' ? '#000000' : '#FFFFFF', color)).toBeGreaterThanOrEqual(3);
});

test('keeps the chosen line color only where it can be seen', () => {
  const on = (name: string) => backgrounds.find(({ id }) => id === name)!;
  const [orange, white] = [on('orange'), on('white')];

  expect(lineColorOn(orange, null)).toBe('white');
  expect(lineColorOn(orange, 'black')).toBe('black');
  expect(lineColorOn(white, 'black')).toBe('black');
  expect(lineColorOn(white, 'yellow')).toBe('orange');
});
