import { randomUUID } from 'expo-crypto';
import * as SecureStore from 'expo-secure-store';

const key = 'walk-earn.device-id';
const options = { keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY };
let cached: Promise<string> | null = null;

// A random ID for this install. The API uses it to tell one device's totals from another's.
// It is not linked to the hardware and changes when the app is reinstalled.
export function getDeviceID() {
  cached ??= (async () => {
    const saved = await SecureStore.getItemAsync(key, options);
    if (saved) return saved;
    const id = randomUUID();
    await SecureStore.setItemAsync(key, id, options);
    return id;
  })().catch((error: unknown) => {
    cached = null;
    throw error;
  });
  return cached;
}
