import { resetAppState } from './app-state';
import { fakeFetch, resetAPI } from './fake-api';
import { resetPhone } from './fake-recorder';
import { storage } from './fake-storage';

jest.mock('expo-secure-store', () => jest.requireActual('./fake-storage').secureStore);
jest.mock('expo-sqlite/kv-store', () => ({ __esModule: true, default: jest.requireActual('./fake-storage').keyValueStore }));
jest.mock('@/features/recording/recorder', () => jest.requireActual('./fake-recorder').recorder);
jest.mock('expo-crypto', () => ({ randomUUID: () => jest.requireActual('node:crypto').randomUUID() }));

beforeEach(() => {
  globalThis.fetch = fakeFetch as typeof fetch;
  storage.clear();
  resetAPI();
  resetPhone();
  resetAppState();
});
