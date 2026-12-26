import { useIsFocused, useNavigation } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';
import { type NativeScrollEvent, type NativeSyntheticEvent, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { screenStyles } from '@/styles/screens';

// For screens that start with a photo behind the clock. The clock is white until the photo of
// this height has scrolled away.
export function usePhotoStatusBar(photoHeight: number) {
  const { top } = useSafeAreaInsets();
  const [overPhoto, setOverPhoto] = useState(true);

  return {
    overPhoto,
    onScroll: ({ nativeEvent }: NativeSyntheticEvent<NativeScrollEvent>) => setOverPhoto(nativeEvent.contentOffset.y < photoHeight - top),
  };
}

// `cover` is the color of a plain top instead of a photo. It hides the light haze that iOS draws
// behind the clock.
export function PhotoStatusBar({ overPhoto, cover }: { overPhoto: boolean; cover?: string }) {
  const { top } = useSafeAreaInsets();
  const navigation = useNavigation();

  const focused = useIsFocused();
  const statusBarStyle = overPhoto ? 'light' : 'dark';

  // iOS takes the color from the stack screen, which is one level up for a screen inside the tabs.
  // This does not use useFocusEffect, which skips the first time a screen is shown.
  useEffect(() => {
    if (!focused) return;
    const screens = [navigation, navigation.getParent()];
    screens.forEach((screen) => screen?.setOptions({ statusBarStyle }));
    return () => screens.forEach((screen) => screen?.setOptions({ statusBarStyle: 'dark' }));
  }, [navigation, focused, statusBarStyle]);

  return (
    <>
      <StatusBar style={statusBarStyle} />
      {(!overPhoto || cover !== undefined) && (
        <View pointerEvents="none" style={[screenStyles.statusBar, { height: top }, overPhoto && { backgroundColor: cover }]} />
      )}
    </>
  );
}
