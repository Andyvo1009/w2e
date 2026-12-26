import { useMemo } from 'react';
import { View } from 'react-native';

import { shareStyles } from '@/styles/recording';

import { drawLines, type Stroke } from './share-route';
import type { TrackPoint } from './types';

type Props = {
  lines: TrackPoint[][];
  side: number;
  thickness: number;
  color: string;
  // The fewest meters that the side stands for.
  smallest?: number;
  // Dashes and gaps in turn. Without them the line is not cut.
  dashes?: readonly number[] | null;
};

// The shape of the route without a map.
export function RouteShape({ lines, side, thickness, color, smallest, dashes }: Props) {
  const strokes = useMemo(() => drawLines(lines, side, smallest, dashes), [lines, side, smallest, dashes]);

  return (
    <View style={{ width: side, height: side }}>
      <Strokes strokes={strokes} thickness={thickness} color={color} />
    </View>
  );
}

// Each piece is a thin rotated view, so the app needs no SVG dependency.
export function Strokes({ strokes, thickness, color }: { strokes: Stroke[]; thickness: number; color: string }) {
  return strokes.map(({ x, y, length, radians }, index) => (
    <View
      key={index}
      style={[
        shareStyles.stroke,
        {
          backgroundColor: color,
          left: x - (length + thickness) / 2,
          top: y - thickness / 2,
          width: length + thickness,
          height: thickness,
          transform: [{ rotate: `${radians}rad` }],
        },
      ]}
    />
  ));
}
