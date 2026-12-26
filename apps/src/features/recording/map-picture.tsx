import type { MapStyle } from './share-options';
import type { Area } from './share-route';

export type MapPictureProps = {
  area: Area;
  size: { width: number; height: number };
  look: MapStyle;
  // Whether the map can be shared. It cannot when it did not load.
  onDone: (shown: boolean) => void;
};

// Web has no map. iOS and Android use map-picture.native.tsx.
export function MapPicture(props: MapPictureProps) {
  void props;
  return null;
}
