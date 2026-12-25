import { SymbolView } from 'expo-symbols';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, View } from 'react-native';
import MapView, { Marker } from 'react-native-maps';

import { ThemedText } from '@/components/themed-text';
import { controlStyles, textStyles } from '@/styles/components';
import { recordingStyles } from '@/styles/recording';
import { palette, size } from '@/styles/tokens';

import type { LiveMapProps } from './live-map';
import { RouteLines } from './route-lines';

// About 400 meters, enough to recognize the streets around the user.
const span = 0.004;

// The route so far. The map follows the user until they move it themselves.
export function LiveMap({ lines, place, live }: LiveMapProps) {
  const map = useRef<MapView>(null);
  const [following, setFollowing] = useState(true);
  const latitude = place?.latitude;
  const longitude = place?.longitude;

  useEffect(() => {
    if (following && latitude !== undefined && longitude !== undefined) {
      map.current?.animateCamera({ center: { latitude, longitude } }, { duration: 500 });
    }
  }, [following, latitude, longitude]);

  if (latitude === undefined || longitude === undefined) {
    return (
      <View style={[recordingStyles.liveMap, recordingStyles.liveMapEmpty]}>
        {live
          ? <ActivityIndicator accessibilityLabel="Đang tìm vị trí của bạn" color={palette.forest} />
          : <ThemedText type="small" style={textStyles.secondary}>Chưa có vị trí nào được ghi.</ThemedText>}
      </View>
    );
  }
  return (
    <View style={recordingStyles.liveMap}>
      <MapView
        ref={map}
        accessibilityLabel="Bản đồ đường đi của bạn"
        initialRegion={{ latitude, longitude, latitudeDelta: span, longitudeDelta: span }}
        onPanDrag={() => setFollowing(false)}
        pitchEnabled={false}
        rotateEnabled={false}
        // Location is off while paused, so the last recorded place is marked instead.
        showsUserLocation={live}
        userInterfaceStyle="light"
        style={recordingStyles.mapFill}>
        <RouteLines lines={lines} />
        {!live && (
          <Marker coordinate={{ latitude, longitude }} anchor={{ x: 0.5, y: 0.5 }}>
            <View style={[recordingStyles.routeEnd, recordingStyles.finish]} />
          </Marker>
        )}
      </MapView>
      {!following && (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Về vị trí của tôi"
          onPress={() => setFollowing(true)}
          style={({ pressed }) => [controlStyles.back, recordingStyles.recenter, pressed && controlStyles.pressed]}>
          <SymbolView name={{ ios: 'scope', android: 'my_location', web: 'my_location' }} tintColor={palette.forest} size={size.tabIcon} />
        </Pressable>
      )}
    </View>
  );
}
