import Constants from 'expo-constants';
import { Platform } from 'react-native';

const webClientId = process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID;
const iosClientId = process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID;

export const googleUnavailableReason = Constants.appOwnership === 'expo'
  ? 'Hãy mở ứng dụng bằng bản dựng phát triển để đăng nhập Google.'
  : !webClientId || (Platform.OS === 'ios' && !iosClientId)
    ? 'Đăng nhập Google chưa được cấu hình trên thiết bị này.'
    : null;

export async function getGoogleIDToken(): Promise<string | null> {
  if (googleUnavailableReason) throw new Error(googleUnavailableReason);

  const { GoogleSignin, isSuccessResponse } = await import('@react-native-google-signin/google-signin');
  GoogleSignin.configure({ webClientId, iosClientId });
  if (Platform.OS === 'android') await GoogleSignin.hasPlayServices();
  const result = await GoogleSignin.signIn();
  if (!isSuccessResponse(result)) return null;
  if (!result.data.idToken) throw new Error('Google did not return an ID token');
  return result.data.idToken;
}

export async function clearGoogleSignIn() {
  if (googleUnavailableReason) return;
  const { GoogleSignin } = await import('@react-native-google-signin/google-signin');
  await GoogleSignin.signOut();
}
