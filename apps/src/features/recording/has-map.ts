import Constants from 'expo-constants';
import { Platform } from 'react-native';

// iOS uses Apple Maps. Google Maps closes an Android app that was built without a key, so app.config.js
// says whether there is one.
export const hasMap = Platform.OS === 'ios'
  || (Platform.OS === 'android' && Constants.expoConfig?.extra?.hasAndroidMap === true);
