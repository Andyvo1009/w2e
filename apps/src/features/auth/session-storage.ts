export async function readRefreshToken(): Promise<string | null> {
  return null;
}

export async function writeRefreshToken(_token: string): Promise<void> {
  throw new Error('Persistent sessions require the native app');
}

export async function deleteRefreshToken(): Promise<void> {}
