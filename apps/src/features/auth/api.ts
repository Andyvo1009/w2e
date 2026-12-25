import { apiRequest } from '@/api/client';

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
  return apiRequest<Session>('auth/google', { method: 'POST', body: { id_token: idToken } satisfies GoogleSignInRequest });
}

export function requestPasswordCode(email: string) {
  return apiRequest<void>('auth/email/password/code', { method: 'POST', body: { email } satisfies PasswordCodeRequest });
}

export function setEmailPassword(email: string, code: string, password: string) {
  return apiRequest<void>('auth/email/password/reset', { method: 'POST', body: { email, code, password } satisfies PasswordResetRequest });
}

export function exchangeEmailPassword(email: string, password: string) {
  return apiRequest<Session>('auth/email/password', { method: 'POST', body: { email, password } satisfies PasswordSignInRequest });
}

export function refreshSession(refreshToken: string) {
  return apiRequest<Session>('auth/refresh', { method: 'POST', body: { refresh_token: refreshToken } satisfies RefreshTokenRequest });
}

export function revokeSession(refreshToken: string) {
  return apiRequest<void>('auth/logout', { method: 'POST', body: { refresh_token: refreshToken } satisfies RefreshTokenRequest });
}

export function saveProfile(accessToken: string, profile: ProfileUpdate) {
  return apiRequest<AuthUser>('me', { method: 'PUT', body: profile, accessToken });
}

export function fetchHealthConsent(accessToken: string, signal: AbortSignal) {
  return apiRequest<HealthConsent>('me/health-consent', { accessToken, signal });
}

// Version 1 describes sharing step counts for goal progress and earning points.
export const healthConsentVersion = 1;

// Steps are read and synced only while the current consent version is granted.
export function allowsStepSharing(consent: HealthConsent) {
  return consent.status === 'granted' && consent.policy_version === healthConsentVersion;
}

export function saveHealthConsent(accessToken: string, granted: boolean) {
  const body: HealthConsentUpdate = granted ? { granted, policy_version: healthConsentVersion } : { granted };
  return apiRequest<HealthConsent>('me/health-consent', { method: 'PUT', body, accessToken });
}

export function deleteCurrentAccount(accessToken: string) {
  return apiRequest<void>('me', { method: 'DELETE', accessToken });
}
