import { Image } from 'expo-image';
import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { Platform, View } from 'react-native';
import MapView from 'react-native-maps';

import { shareCard, shareStyles } from '@/styles/recording';

import type { MapPictureProps } from './map-picture';

// Apple Maps can be captured with the rest of the image. Its own snapshot would follow the dark mode
// of the phone instead of the chosen look. Google Maps is missing from captured views, so Android
// shows a snapshot of it instead.
const needsSnapshot = Platform.OS === 'android';
const longestWait = 15_000;

export function MapPicture({ area, look, onDone }: MapPictureProps) {
  const map = useRef<MapView>(null);
  // Kept in memory, so no picture of where the user walks is left in a file.
  const [snapshot, setSnapshot] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  const fail = useEffectEvent(() => onDone(false));

  useEffect(() => {
    if (ready) return;
    const timer = setTimeout(fail, longestWait);
    return () => clearTimeout(timer);
  }, [ready]);

  const finish = () => {
    setReady(true);
    onDone(true);
  };

  const takeSnapshot = async () => {
    try {
      const jpg = await map.current?.takeSnapshot({ ...shareCard, format: 'jpg', quality: 0.9, result: 'base64' });
      if (jpg) setSnapshot(`data:image/jpeg;base64,${jpg}`);
    } catch {
      onDone(false);
    }
  };

  if (snapshot !== null) {
    return <Image source={{ uri: snapshot }} cachePolicy="none" onDisplay={finish} onError={() => onDone(false)} style={shareStyles.cover} />;
  }

  return (
    <View pointerEvents="none" style={shareStyles.cover}>
      <MapView
        ref={map}
        mapType={look === 'satellite' ? 'satellite' : 'standard'}
        userInterfaceStyle={look === 'dark' ? 'dark' : 'light'}
        initialRegion={area}
        // Shops and sights would hide the route. Only Apple Maps can leave them out.
        showsPointsOfInterests={false}
        toolbarEnabled={false}
        zoomControlEnabled={false}
        onMapReady={needsSnapshot ? undefined : finish}
        onMapLoaded={needsSnapshot ? () => void takeSnapshot() : undefined}
        style={shareStyles.cover}
      />
    </View>
  );
}
