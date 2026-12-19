import * as SecureStore from 'expo-secure-store';

const key = 'walk-earn.refresh-token';
const options = { keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY };

export function readRefreshToken() {
  return SecureStore.getItemAsync(key, options);
}

export function writeRefreshToken(token: string) {
  return SecureStore.setItemAsync(key, token, options);
}

export function deleteRefreshToken() {
  return SecureStore.deleteItemAsync(key, options);
}
