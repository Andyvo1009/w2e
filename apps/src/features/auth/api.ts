const apiURL = process.env.EXPO_PUBLIC_API_URL?.replace(/\/+$/, '');

export const hasAuthAPI = Boolean(apiURL);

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

export class AuthAPIError extends Error {
  constructor(readonly status: number) {
    super(`Authentication request failed (${status})`);
  }
}

async function request<T>(
  path: string,
  body: Record<string, unknown>,
  { method = 'POST', accessToken }: { method?: 'POST' | 'PUT'; accessToken?: string } = {},
): Promise<T> {
  if (!apiURL) throw new Error('Missing authentication API URL');

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12000);
  try {
    const response = await fetch(`${apiURL}/api/v1/${path}`, {
      method,
      headers: {
        'Content-Type': 'application/json',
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
  }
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
