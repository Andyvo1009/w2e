import { randomUUID } from 'expo-crypto';

// The web build has no secure storage, so the ID lasts until the page reloads.
let id: string | null = null;

export async function getDeviceID() {
  id ??= randomUUID();
  return id;
}
