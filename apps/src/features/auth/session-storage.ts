import type { SavedSession } from './dto';

export async function readSavedSession(): Promise<SavedSession | null> {
  return null;
}

export async function writeSavedSession(_session: SavedSession): Promise<void> {
  throw new Error('Persistent sessions require the native app');
}

export async function deleteSavedSession(): Promise<void> {}
