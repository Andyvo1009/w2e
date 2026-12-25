import * as SecureStore from 'expo-secure-store';

import type { SavedSession } from './dto';

const key = 'walk-earn.refresh-token';
const options = { keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY };

export async function readSavedSession(): Promise<SavedSession | null> {
  const value = await SecureStore.getItemAsync(key, options);
  if (!value) return null;
  // Earlier app versions saved only the token.
  return value.startsWith('{') ? JSON.parse(value) as SavedSession : { refreshToken: value, user: null };
}

// One entry holds both, so a token is never paired with another account's profile.
export function writeSavedSession(session: SavedSession) {
  return SecureStore.setItemAsync(key, JSON.stringify(session), options);
}

export function deleteSavedSession() {
  return SecureStore.deleteItemAsync(key, options);
}
