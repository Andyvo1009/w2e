import { SymbolView } from 'expo-symbols';
import { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import MapView, { Marker } from 'react-native-maps';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useReducedMotion } from '@/components/use-reduced-motion';
import { controlStyles } from '@/styles/components';
import { palette, size, spacing } from '@/styles/tokens';

import type { LiveMapProps } from './live-map';
import { RouteLines } from './route-lines';
import { recordingStyles } from './styles';

// About 400 meters, enough to recognize the streets around the user.
const span = 0.004;
// The pilot city, until the phone knows where it is.
const city = { latitude: 10.7769, longitude: 106.7009, latitudeDelta: 0.06, longitudeDelta: 0.06 };

// The route so far. The map follows the user until they move it themselves.
export function LiveMap({ lines, place, live, covered }: LiveMapProps) {
  const map = useRef<MapView>(null);
  const reducedMotion = useReducedMotion();
  const [following, setFollowing] = useState(true);
  const latitude = place?.latitude;
  const longitude = place?.longitude;
  const { top, bottom } = covered;
  const safeArea = useSafeAreaInsets();

  useEffect(() => {
    if (!following || latitude === undefined || longitude === undefined) return;
    const center = { latitude, longitude };
    // Keeps the user in the middle either way, without the slide when they asked for less motion.
    if (reducedMotion) map.current?.setCamera({ center });
    else map.current?.animateCamera({ center }, { duration: 500 });
  }, [following, latitude, longitude, reducedMotion, top, bottom]);

  const known = latitude !== undefined && longitude !== undefined;
  return (
    <View style={StyleSheet.absoluteFill}>
      <MapView
        // Starts again at street level once the first position is known.
        key={known ? 'user' : 'city'}
        ref={map}
        accessibilityLabel="Bản đồ đường đi của bạn"
        initialRegion={known ? { latitude, longitude, latitudeDelta: span, longitudeDelta: span } : city}
        // The map adds the safe area to this by itself.
        mapPadding={{ top: Math.max(0, top - safeArea.top), bottom: Math.max(0, bottom - safeArea.bottom), left: 0, right: 0 }}
        onPanDrag={() => setFollowing(false)}
        pitchEnabled={false}
        rotateEnabled={false}
        // Location is off while paused, so the last recorded place is marked instead.
        showsUserLocation={live}
        userInterfaceStyle="light"
        style={recordingStyles.mapFill}>
        <RouteLines lines={lines} />
        {!live && known && (
          <Marker coordinate={{ latitude, longitude }} anchor={{ x: 0.5, y: 0.5 }}>
            <View style={[recordingStyles.routeEnd, recordingStyles.finish]} />
          </Marker>
        )}
      </MapView>
      {!following && known && (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Về vị trí của tôi"
          onPress={() => setFollowing(true)}
          style={({ pressed }) => [
            controlStyles.back,
            recordingStyles.floating,
            recordingStyles.recenter,
            { bottom: bottom + spacing.md },
            pressed && controlStyles.pressed,
          ]}>
          <SymbolView name={{ ios: 'scope', android: 'my_location', web: 'my_location' }} tintColor={palette.forest} size={size.tabIcon} />
        </Pressable>
      )}
    </View>
  );
}
