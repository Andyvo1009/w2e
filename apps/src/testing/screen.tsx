import { Slot } from 'expo-router';
import { renderRouter } from 'expo-router/testing-library';
import type { ReactElement } from 'react';

import type { AuthUser, SavedSession, Session } from '@/features/auth/dto';
import { AuthProvider, useAuth } from '@/features/auth/session-context';

import { answer } from './fake-api';
import { storage } from './fake-storage';

export const user: AuthUser = {
  id: 'user-1',
  email: 'an@example.com',
  full_name: 'Nguyễn An',
  daily_step_goal: 8_000,
  onboarded_at: '2026-12-01T00:00:00Z',
};

export function sessionWith(token: string, expiresIn = 3_600): Session {
  return { access_token: token, refresh_token: `refresh-${token}`, expires_in: expiresIn, user };
}

const sessionKey = 'walk-earn.refresh-token';

export function saveSession(session: SavedSession) {
  storage.set(sessionKey, JSON.stringify(session));
}

export function savedSession() {
  const value = storage.get(sessionKey);
  return value === undefined ? null : JSON.parse(value) as SavedSession;
}

// Waits for the saved session, like the app's own layout.
function SignedIn() {
  return useAuth().loading ? null : <Slot />;
}

function Layout() {
  return <AuthProvider><SignedIn /></AuthProvider>;
}

// Shows a screen to the signed-in user. The other routes are empty, for screens that open them.
export async function renderSignedIn(screen: () => ReactElement | null, others: string[] = []) {
  saveSession({ refreshToken: 'saved', user });
  answer({ 'POST auth/refresh': sessionWith('access') });
  await renderRouter({
    _layout: Layout,
    index: screen,
    ...Object.fromEntries(others.map((route) => [route, () => null])),
  });
}
