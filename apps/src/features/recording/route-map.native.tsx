import { View } from 'react-native';
import MapView, { Marker } from 'react-native-maps';

import { recordingStyles } from '@/styles/recording';

import { hasMap } from './has-map';
import { NoRouteMap } from './no-route-map';
import { RouteLines } from './route-lines';
import type { RouteMapProps } from './route-map';
import { streetsOnly } from './streets-only';
import type { TrackPoint } from './types';

// About 300 meters, so a short route is not zoomed in to a few houses.
const smallestSpan = 0.003;
const margin = 1.4;

export function RouteMap(props: RouteMapProps) {
  return hasMap ? <FinishedMap {...props} /> : <NoRouteMap />;
}

function FinishedMap({ lines, label }: RouteMapProps) {
  const start = lines[0][0];
  const finish = lines[lines.length - 1].at(-1) ?? start;

  return (
    <View accessible accessibilityRole="image" accessibilityLabel={label} style={recordingStyles.map}>
      <MapView
        initialRegion={regionOf(lines)}
        {...streetsOnly}
        pitchEnabled={false}
        rotateEnabled={false}
        // Android adds its own buttons unless they are turned off.
        toolbarEnabled={false}
        zoomControlEnabled={false}
        userInterfaceStyle="light"
        style={recordingStyles.mapFill}>
        <RouteLines lines={lines} />
        <Marker coordinate={start} anchor={{ x: 0.5, y: 0.5 }}>
          <View style={recordingStyles.start} />
        </Marker>
        <Marker coordinate={finish} anchor={{ x: 0.5, y: 0.5 }}>
          <View style={recordingStyles.finish} />
        </Marker>
      </MapView>
    </View>
  );
}

function regionOf(lines: TrackPoint[][]) {
  const south = Math.min(...lines.map((line) => Math.min(...line.map((point) => point.latitude))));
  const north = Math.max(...lines.map((line) => Math.max(...line.map((point) => point.latitude))));
  const west = Math.min(...lines.map((line) => Math.min(...line.map((point) => point.longitude))));
  const east = Math.max(...lines.map((line) => Math.max(...line.map((point) => point.longitude))));
  return {
    latitude: (south + north) / 2,
    longitude: (west + east) / 2,
    latitudeDelta: Math.max((north - south) * margin, smallestSpan),
    longitudeDelta: Math.max((east - west) * margin, smallestSpan),
  };
}
