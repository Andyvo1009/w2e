import { SymbolView } from 'expo-symbols';
import { useEffect, useRef, useState } from 'react';
import { Platform, Pressable, View } from 'react-native';
import MapView, { Marker } from 'react-native-maps';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useReducedMotion } from '@/components/use-reduced-motion';
import { controlStyles } from '@/styles/components';
import { recordingStyles } from '@/styles/recording';
import { palette, size, spacing } from '@/styles/tokens';

import { hasMap } from './has-map';
import type { LiveMapProps } from './live-map';
import { RouteLines } from './route-lines';
import { streetsOnly } from './streets-only';

// About 400 meters, enough to recognize the streets around the user.
const span = 0.004;
// The pilot city, until the phone knows where it is.
const city = { latitude: 10.7769, longitude: 106.7009, latitudeDelta: 0.06, longitudeDelta: 0.06 };

// The route so far, filling the view around it. The map follows the user until they move it themselves.
export function LiveMap(props: LiveMapProps) {
  return hasMap ? <MovingMap {...props} /> : null;
}

function MovingMap({ lines, place, live, covered }: LiveMapProps) {
  const map = useRef<MapView>(null);
  const reducedMotion = useReducedMotion();
  const insets = useSafeAreaInsets();
  // Behind the controls, the iOS map adds the safe area to its padding by itself.
  const added = Platform.OS === 'ios' ? insets : { top: 0, bottom: 0 };
  const [following, setFollowing] = useState(true);
  const latitude = place?.latitude;
  const longitude = place?.longitude;
  const top = covered?.top;
  const bottom = covered?.bottom;

  useEffect(() => {
    if (!following || latitude === undefined || longitude === undefined) return;
    const center = { latitude, longitude };
    if (reducedMotion) map.current?.setCamera({ center });
    else map.current?.animateCamera({ center }, { duration: 500 });
  }, [following, latitude, longitude, reducedMotion, top, bottom]);

  const known = latitude !== undefined && longitude !== undefined;
  return (
    <View style={recordingStyles.mapFill}>
      <MapView
        // Starts again at street level once the first position is known.
        key={known ? 'user' : 'city'}
        ref={map}
        accessibilityLabel="Bản đồ đường đi của bạn"
        initialRegion={known ? { latitude, longitude, latitudeDelta: span, longitudeDelta: span } : city}
        mapPadding={covered && {
          top: Math.max(0, covered.top - added.top),
          bottom: Math.max(0, covered.bottom - added.bottom),
          left: 0,
          right: 0,
        }}
        onPanDrag={() => setFollowing(false)}
        {...streetsOnly}
        pitchEnabled={false}
        rotateEnabled={false}
        // Location is off while paused, so the last recorded place is marked instead.
        showsUserLocation={live}
        // Android adds its own buttons unless they are turned off.
        showsMyLocationButton={false}
        toolbarEnabled={false}
        zoomControlEnabled={false}
        tintColor={palette.accent}
        userInterfaceStyle="light"
        style={recordingStyles.mapFill}>
        <RouteLines lines={lines} />
        {!live && known && (
          <Marker coordinate={{ latitude, longitude }} anchor={{ x: 0.5, y: 0.5 }}>
            <View style={recordingStyles.finish} />
          </Marker>
        )}
      </MapView>
      {!following && known && (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Về vị trí của tôi"
          onPress={() => setFollowing(true)}
          style={({ pressed }) => [
            controlStyles.round,
            controlStyles.floating,
            recordingStyles.recenter,
            { bottom: (covered?.bottom ?? 0) + spacing.md },
            pressed && controlStyles.pressed,
          ]}>
          <SymbolView name={{ ios: 'scope', android: 'my_location', web: 'my_location' }} tintColor={palette.ink} size={size.icon} />
        </Pressable>
      )}
    </View>
  );
}
