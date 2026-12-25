import { api, publicAPI } from '@/api/client';

import type {
  AppleSignInRequest,
  AuthUser,
  Consent,
  ConsentUpdate,
  GoogleSignInRequest,
  PasswordCodeRequest,
  PasswordResetRequest,
  PasswordSignInRequest,
  ProfileUpdate,
  RefreshTokenRequest,
  Session,
} from './dto';

export function exchangeGoogleToken(idToken: string) {
  return publicAPI.post<Session, GoogleSignInRequest>('auth/google', { id_token: idToken });
}

export function exchangeAppleCredential(credential: AppleSignInRequest) {
  return publicAPI.post<Session, AppleSignInRequest>('auth/apple', credential);
}

export function requestPasswordCode(email: string) {
  return publicAPI.post<void, PasswordCodeRequest>('auth/email/password/code', { email });
}

export function setEmailPassword(email: string, code: string, password: string) {
  return publicAPI.post<void, PasswordResetRequest>('auth/email/password/reset', { email, code, password });
}

export function exchangeEmailPassword(email: string, password: string) {
  return publicAPI.post<Session, PasswordSignInRequest>('auth/email/password', { email, password });
}

export function refreshSession(refreshToken: string) {
  return publicAPI.post<Session, RefreshTokenRequest>('auth/refresh', { refresh_token: refreshToken });
}

export function revokeSession(refreshToken: string) {
  return publicAPI.post<void, RefreshTokenRequest>('auth/logout', { refresh_token: refreshToken });
}

export function saveProfile(profile: ProfileUpdate) {
  return api.put<AuthUser, ProfileUpdate>('me', profile);
}

// Safe to repeat. The API keeps the first time.
export function saveOnboarded() {
  return api.post<AuthUser, undefined>('me/onboarding', undefined);
}

export function fetchHealthConsent(signal: AbortSignal) {
  return api.get<Consent>('me/health-consent', signal);
}

// Version 1 describes sharing step counts for goal progress and earning points.
export const healthConsentVersion = 1;

// Steps are read and synced only while the current consent version is granted.
export function allowsStepSharing(consent: Consent) {
  return consent.status === 'granted' && consent.policy_version === healthConsentVersion;
}

export function saveHealthConsent(granted: boolean) {
  return api.put<Consent, ConsentUpdate>(
    'me/health-consent',
    granted ? { granted, policy_version: healthConsentVersion } : { granted },
  );
}

export function deleteCurrentAccount() {
  return api.delete('me');
}
