const apiURL = process.env.EXPO_PUBLIC_API_URL?.replace(/\/+$/, '');

export const hasAuthAPI = Boolean(apiURL && (__DEV__ || apiURL.startsWith('https://')));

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

export class AuthAPIError extends Error {
  constructor(readonly status: number) {
    super(`Authentication request failed (${status})`);
  }
}

async function request<T>(
  path: string,
  body: Record<string, unknown> | undefined,
  { method = 'POST', accessToken, signal }: {
    method?: 'GET' | 'POST' | 'PUT' | 'DELETE';
    accessToken?: string;
    signal?: AbortSignal;
  } = {},
): Promise<T> {
  if (!hasAuthAPI) throw new Error('Missing or insecure authentication API URL');

  const controller = new AbortController();
  const abort = () => controller.abort();
  if (signal?.aborted) abort();
  else signal?.addEventListener('abort', abort);
  const timer = setTimeout(abort, 12000);
  try {
    const response = await fetch(`${apiURL}/api/v1/${path}`, {
      method,
      headers: {
        ...(body && { 'Content-Type': 'application/json' }),
        ...(accessToken && { Authorization: `Bearer ${accessToken}` }),
      },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
    if (!response.ok) throw new AuthAPIError(response.status);
    if (response.status === 204) return undefined as T;
    return (await response.json()) as T;
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', abort);
  }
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

export function saveHealthConsent(accessToken: string, granted: boolean) {
  // Version 1 describes sharing step counts for goal progress and earning points.
  const body = granted ? { granted, policy_version: 1 } : { granted };
  return request<HealthConsent>('me/health-consent', body, { method: 'PUT', accessToken });
}

export function deleteCurrentAccount(accessToken: string) {
  return request<void>('me', undefined, { method: 'DELETE', accessToken });
}
