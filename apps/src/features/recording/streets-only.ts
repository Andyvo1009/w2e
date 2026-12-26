import type { MapViewProps } from 'react-native-maps';

// Leaves shops, sights and stations off the map, so the streets and the route stand out.
// Apple Maps reads the first setting and Google Maps the second. Parks keep their color.
export const streetsOnly: Pick<MapViewProps, 'showsPointsOfInterests' | 'customMapStyle'> = {
  showsPointsOfInterests: false,
  customMapStyle: [
    { featureType: 'poi', elementType: 'labels', stylers: [{ visibility: 'off' }] },
    { featureType: 'transit', elementType: 'labels', stylers: [{ visibility: 'off' }] },
  ],
};
