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

export type Session = {
  access_token: string;
  refresh_token: string;
  expires_in: number;
  user: AuthUser;
};

function request<T>(
  path: string,
  body: Record<string, unknown>,
  { method = 'POST', accessToken }: { method?: 'POST' | 'PUT'; accessToken?: string } = {},
) {
  return apiRequest<T>(path, { method, body, accessToken });
}

export function exchangeGoogleToken(idToken: string) {
  return request<Session>('auth/google', { id_token: idToken });
}

export function requestEmailCode(email: string) {
  return request<void>('auth/email/code', { email });
}

export function exchangeEmailCode(email: string, code: string) {
  return request<Session>('auth/email/verify', { email, code });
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
