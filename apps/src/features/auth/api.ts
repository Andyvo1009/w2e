import { api } from '@/api/client';

import type {
  AuthUser,
  GoogleSignInRequest,
  HealthConsent,
  HealthConsentUpdate,
  PasswordCodeRequest,
  PasswordResetRequest,
  PasswordSignInRequest,
  ProfileUpdate,
  RefreshTokenRequest,
  Session,
} from './dto';

export function exchangeGoogleToken(idToken: string) {
  return api.post<Session, GoogleSignInRequest>('auth/google', { id_token: idToken });
}

export function requestPasswordCode(email: string) {
  return api.post<void, PasswordCodeRequest>('auth/email/password/code', { email });
}

export function setEmailPassword(email: string, code: string, password: string) {
  return api.post<void, PasswordResetRequest>('auth/email/password/reset', { email, code, password });
}

export function exchangeEmailPassword(email: string, password: string) {
  return api.post<Session, PasswordSignInRequest>('auth/email/password', { email, password });
}

export function refreshSession(refreshToken: string) {
  return api.post<Session, RefreshTokenRequest>('auth/refresh', { refresh_token: refreshToken });
}

export function revokeSession(refreshToken: string) {
  return api.post<void, RefreshTokenRequest>('auth/logout', { refresh_token: refreshToken });
}

export function saveProfile(accessToken: string, profile: ProfileUpdate) {
  return api.put<AuthUser, ProfileUpdate>('me', profile, { accessToken });
}

export function fetchHealthConsent(accessToken: string, signal: AbortSignal) {
  return api.get<HealthConsent>('me/health-consent', { accessToken, signal });
}

// Version 1 describes sharing step counts for goal progress and earning points.
export const healthConsentVersion = 1;

// Steps are read and synced only while the current consent version is granted.
export function allowsStepSharing(consent: HealthConsent) {
  return consent.status === 'granted' && consent.policy_version === healthConsentVersion;
}

export function saveHealthConsent(accessToken: string, granted: boolean) {
  return api.put<HealthConsent, HealthConsentUpdate>(
    'me/health-consent',
    granted ? { granted, policy_version: healthConsentVersion } : { granted },
    { accessToken },
  );
}

export function deleteCurrentAccount(accessToken: string) {
  return api.delete('me', { accessToken });
}
