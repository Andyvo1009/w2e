import type { AppleSignInRequest } from './dto';

export type AppleModule = typeof import('expo-apple-authentication');

export async function loadAppleSignIn(): Promise<AppleModule | null> {
  return null;
}

export async function getAppleCredential(): Promise<AppleSignInRequest | null> {
  throw new Error('Apple sign-in requires the iOS app');
}
