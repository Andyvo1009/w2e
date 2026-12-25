import { createContext, type PropsWithChildren, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';

import { ApiError, connectSession, refreshEarly } from '@/api/client';
import { forgetGoalReached } from '@/features/activity/goal-reached-store';
import { deleteUserRecordings, finishRecording } from '@/features/recording/recorder';
import { writeRewardGoal } from '@/features/rewards/reward-goal-store';

import { deleteCurrentAccount, exchangeAppleCredential, exchangeEmailPassword, exchangeGoogleToken, refreshSession, revokeSession, saveOnboarded, saveProfile } from './api';
import { getAppleCredential } from './apple';
import type { AuthUser, ProfileUpdate, Session } from './dto';
import { clearGoogleSignIn, getGoogleIDToken } from './google';
import { notifyReconnected } from './session-changes';
import { deleteSavedSession, readSavedSession, writeSavedSession } from './session-storage';

// How long the splash waits for the API before the app opens as the saved user.
const launchWait = 3_000;

// Stays after `expiresAt` when the API cannot be reached, so the app keeps working offline.
type ActiveSession = { user: AuthUser; accessToken: string; expiresAt: number };

type AuthContextValue = {
  session: ActiveSession | null;
  loading: boolean;
  recoveryMessage: string | null;
  accountDeleted: boolean;
  restore: () => Promise<void>;
  signIn: () => Promise<void>;
  signInWithApple: () => Promise<void>;
  signInWithPassword: (email: string, password: string) => Promise<void>;
  updateProfile: (profile: ProfileUpdate) => Promise<AuthUser>;
  completeOnboarding: () => Promise<AuthUser>;
  signOut: () => Promise<void>;
  deleteAccount: () => Promise<void>;
};

function isExpiring({ expiresAt }: ActiveSession) {
  return Date.now() + refreshEarly >= expiresAt;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: PropsWithChildren) {
  const [session, setSession] = useState<ActiveSession | null>(null);
  const [loading, setLoading] = useState(true);
  const [recoveryMessage, setRecoveryMessage] = useState<string | null>(null);
  const [accountDeleted, setAccountDeleted] = useState(false);
  const refreshing = useRef<Promise<void> | null>(null);
  const changingAccount = useRef(false);
  const sessionRef = useRef<ActiveSession | null>(null);
  // The saved session could not be checked yet, usually because there is no connection.
  const unconfirmed = useRef(false);

  useEffect(() => { sessionRef.current = session; }, [session]);

  const saveSession = useCallback(async (payload: Session) => {
    await writeSavedSession({ refreshToken: payload.refresh_token, user: payload.user });
    const next = {
      user: payload.user,
      accessToken: payload.access_token,
      expiresAt: Date.now() + payload.expires_in * 1000,
    };
    sessionRef.current = next;
    setSession(next);
    setRecoveryMessage(null);
    setAccountDeleted(false);
    if (unconfirmed.current) {
      unconfirmed.current = false;
      notifyReconnected();
    }
  }, []);

  const refresh = useCallback(() => {
    if (!refreshing.current) {
      refreshing.current = (async () => {
        let user: AuthUser | null = null;
        const openOffline = () => {
          unconfirmed.current = true;
          if (sessionRef.current || !user) return;
          // Already expired, so the first request checks the session again.
          sessionRef.current = { user, accessToken: '', expiresAt: 0 };
          setSession(sessionRef.current);
          setRecoveryMessage(null);
          setLoading(false);
        };
        try {
          const saved = await readSavedSession();
          user = saved?.user ?? null;
          if (saved) {
            const waiting = setTimeout(openOffline, launchWait);
            await saveSession(await refreshSession(saved.refreshToken).finally(() => clearTimeout(waiting)));
          } else {
            unconfirmed.current = false;
            setRecoveryMessage(null);
          }
        } catch (error) {
          if (error instanceof ApiError && error.status === 401 && error.code === 'invalid_session') {
            unconfirmed.current = false;
            await deleteSavedSession().catch(() => undefined);
            await finishRecording().catch(() => undefined); // location stops when the account signs out
            sessionRef.current = null;
            setSession(null);
            setRecoveryMessage('Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.');
          } else {
            openOffline();
            if (!sessionRef.current) setRecoveryMessage('Chưa thể khôi phục phiên đăng nhập. Hãy kiểm tra kết nối rồi thử lại.');
          }
        } finally {
          refreshing.current = null;
          setLoading(false);
        }
      })();
    }
    return refreshing.current;
  }, [saveSession]);

  const restore = useCallback(() => changingAccount.current ? Promise.resolve() : refresh(), [refresh]);

  // Lets the API client attach the access token and refresh it.
  useEffect(() => connectSession({
    current: () => {
      const active = sessionRef.current;
      return active && { userID: active.user.id, accessToken: active.accessToken, expiresAt: active.expiresAt };
    },
    refresh: restore,
  }), [restore]);

  useEffect(() => { void restore(); }, [restore]);

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      if (state !== 'active') return;
      if (unconfirmed.current || (session && isExpiring(session))) void restore();
    });
    return () => subscription.remove();
  }, [restore, session]);

  useEffect(() => {
    const remaining = session ? session.expiresAt - Date.now() : 0;
    // An expired session is checked again by the next request or when the app is opened.
    if (remaining <= 0) return;
    const timer = setTimeout(() => { void restore(); }, Math.max(0, remaining - refreshEarly));
    return () => clearTimeout(timer);
  }, [restore, session]);

  const finishSignIn = useCallback(async (exchange: () => Promise<Session | null>) => {
    if (changingAccount.current) return;
    changingAccount.current = true;
    try {
      await refreshing.current;
      if (sessionRef.current) return; // the saved session was restored in the meantime
      const payload = await exchange();
      if (payload) await saveSession(payload);
    } finally {
      changingAccount.current = false;
    }
  }, [saveSession]);

  const signIn = () => finishSignIn(async () => {
    const token = await getGoogleIDToken();
    return token ? exchangeGoogleToken(token) : null;
  });
  const signInWithApple = () => finishSignIn(async () => {
    const credential = await getAppleCredential();
    return credential && exchangeAppleCredential(credential);
  });
  const signInWithPassword = (email: string, password: string) => finishSignIn(() => exchangeEmailPassword(email, password));

  // Requests cannot refresh the session while the account is changing, so this happens first.
  async function prepareRequest() {
    await refreshing.current;
    if (sessionRef.current && isExpiring(sessionRef.current)) await refresh();
  }

  // Runs a request that returns the changed user, and keeps the result.
  async function changeUser(request: () => Promise<AuthUser>) {
    if (!session) throw new ApiError(401);
    if (changingAccount.current) throw new Error('An account operation is already running');
    changingAccount.current = true;
    try {
      await prepareRequest();
      const user = await request();
      setSession((active) => active?.user.id === user.id ? { ...active, user } : active);
      // The next refresh saves the profile again if this fails.
      await readSavedSession().then((saved) => saved && writeSavedSession({ ...saved, user })).catch(() => undefined);
      return user;
    } finally {
      changingAccount.current = false;
    }
  }

  const updateProfile = (profile: ProfileUpdate) => changeUser(() => saveProfile(profile));
  const completeOnboarding = () => changeUser(saveOnboarded);

  const signOut = useCallback(async () => {
    if (changingAccount.current) return;
    changingAccount.current = true;
    try {
      await refreshing.current;
      const saved = await readSavedSession().catch(() => null);
      await deleteSavedSession();
      await finishRecording().catch(() => undefined); // location stops when the account signs out
      unconfirmed.current = false;
      sessionRef.current = null;
      setSession(null);
      setRecoveryMessage(null);
      // Signing out works offline. The token is already gone from this phone if this fails.
      if (saved) void revokeSession(saved.refreshToken).catch(() => undefined);
      await clearGoogleSignIn().catch(() => undefined);
    } finally {
      changingAccount.current = false;
    }
  }, []);

  async function deleteAccount() {
    if (!session) throw new ApiError(401);
    if (changingAccount.current) throw new Error('An account operation is already running');
    changingAccount.current = true;
    let refreshAfterFailure = false;
    try {
      await prepareRequest();
      await deleteCurrentAccount();
      await deleteSavedSession().catch(() => undefined);
      await deleteUserRecordings(session.user.id).catch(() => undefined);
      await writeRewardGoal(session.user.id, null).catch(() => undefined);
      await forgetGoalReached(session.user.id).catch(() => undefined);
      setRecoveryMessage(null);
      setAccountDeleted(true);
      sessionRef.current = null;
      setSession(null);
      await clearGoogleSignIn().catch(() => undefined);
    } catch (err) {
      refreshAfterFailure = err instanceof ApiError && err.status === 401;
      throw err;
    } finally {
      changingAccount.current = false;
      if (refreshAfterFailure) void restore();
    }
  }

  return (
    <AuthContext.Provider value={{ session, loading, recoveryMessage, accountDeleted, restore, signIn, signInWithApple, signInWithPassword, updateProfile, completeOnboarding, signOut, deleteAccount }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const auth = useContext(AuthContext);
  if (!auth) throw new Error('useAuth requires AuthProvider');
  return auth;
}
