import { ApiError, apiRequest, hasAPI } from '@/api/client';

// Kept under the old names for the sign-in screens.
export { ApiError as AuthAPIError, hasAPI as hasAuthAPI };

export type AuthUser = {
  id: string;
  email: string;
  full_name: string;
  daily_step_goal?: number | null;
};

export type ProfileUpdate = {
  full_name: string;
  daily_step_goal: number | null;
};

export type HealthConsent = {
  status: 'not_set' | 'granted' | 'denied' | 'revoked';
  policy_version: number | null;
  updated_at: string | null;
};

export type Session = {
  access_token: string;
  refresh_token: string;
  expires_in: number;
  user: AuthUser;
};

function request<T>(
  path: string,
  body: Record<string, unknown> | undefined,
  { method = 'POST', accessToken, signal }: {
    method?: 'GET' | 'POST' | 'PUT' | 'DELETE';
    accessToken?: string;
    signal?: AbortSignal;
  } = {},
) {
  return apiRequest<T>(path, { method, body, accessToken, signal });
}

export function exchangeGoogleToken(idToken: string) {
  return request<Session>('auth/google', { id_token: idToken });
}

export function requestPasswordCode(email: string) {
  return request<void>('auth/email/password/code', { email });
}

export function setEmailPassword(email: string, code: string, password: string) {
  return request<void>('auth/email/password/reset', { email, code, password });
}

export function exchangeEmailPassword(email: string, password: string) {
  return request<Session>('auth/email/password', { email, password });
}

export function refreshSession(refreshToken: string) {
  return request<Session>('auth/refresh', { refresh_token: refreshToken });
}

export function revokeSession(refreshToken: string) {
  return request<void>('auth/logout', { refresh_token: refreshToken });
}

export function saveProfile(accessToken: string, profile: ProfileUpdate) {
  return request<AuthUser>('me', profile, { method: 'PUT', accessToken });
}

export function fetchHealthConsent(accessToken: string, signal: AbortSignal) {
  return request<HealthConsent>('me/health-consent', undefined, { method: 'GET', accessToken, signal });
}

// Version 1 describes sharing step counts for goal progress and earning points.
export const healthConsentVersion = 1;

// Steps are read and synced only while the current consent version is granted.
export function allowsStepSharing(consent: HealthConsent) {
  return consent.status === 'granted' && consent.policy_version === healthConsentVersion;
}

export function saveHealthConsent(accessToken: string, granted: boolean) {
  const body = granted ? { granted, policy_version: healthConsentVersion } : { granted };
  return request<HealthConsent>('me/health-consent', body, { method: 'PUT', accessToken });
}

export function deleteCurrentAccount(accessToken: string) {
  return request<void>('me', undefined, { method: 'DELETE', accessToken });
}
