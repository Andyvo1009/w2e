import { useMemo } from 'react';
import { View } from 'react-native';

import { shareStyles } from '@/styles/recording';

import { drawLines } from './share-route';
import type { TrackPoint } from './types';

type Props = { lines: TrackPoint[][]; side: number; thickness: number; color: string };

// The shape of the route without a map. Each piece is a thin rotated view, so the app needs no SVG dependency.
export function RouteShape({ lines, side, thickness, color }: Props) {
  const strokes = useMemo(() => drawLines(lines, side), [lines, side]);

  return (
    <View style={[shareStyles.route, { width: side, height: side }]}>
      {strokes.map(({ x, y, length, radians }, index) => (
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
      ))}
    </View>
  );
}
