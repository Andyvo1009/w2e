import { CryptoDigestAlgorithm, digestStringAsync, getRandomBytes } from 'expo-crypto';

import { isExpoGo } from '@/features/activity/sample-steps';

import type { AppleModule } from './apple';
import type { AppleSignInRequest } from './dto';

// Set only for builds whose App ID and API are ready for Apple sign-in.
const enabled = process.env.EXPO_PUBLIC_APPLE_SIGN_IN === 'true' && !isExpoGo;

// Null when this build or device cannot sign in with Apple. Loaded on demand, because older
// development builds do not include the native module.
export async function loadAppleSignIn(): Promise<AppleModule | null> {
  if (!enabled) return null;
  const apple = await import('expo-apple-authentication');
  return await apple.isAvailableAsync() ? apple : null;
}

// Null when the user cancels.
export async function getAppleCredential(): Promise<AppleSignInRequest | null> {
  const apple = await loadAppleSignIn();
  if (!apple) throw new Error('Apple sign-in is not available');

  // Apple puts the hash in the identity token, and the API checks it against the nonce.
  const nonce = Array.from(getRandomBytes(32), (byte) => byte.toString(16).padStart(2, '0')).join('');
  try {
    const { identityToken, authorizationCode, fullName } = await apple.signInAsync({
      requestedScopes: [apple.AppleAuthenticationScope.FULL_NAME, apple.AppleAuthenticationScope.EMAIL],
      nonce: await digestStringAsync(CryptoDigestAlgorithm.SHA256, nonce),
    });
    if (!identityToken || !authorizationCode) throw new Error('Apple did not return a credential');
    return {
      identity_token: identityToken,
      authorization_code: authorizationCode,
      nonce,
      full_name: fullName ? apple.formatFullName(fullName) : '',
    };
  } catch (error) {
    if ((error as { code?: string }).code === 'ERR_REQUEST_CANCELED') return null;
    throw error;
  }
}
