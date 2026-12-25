import { createContext, type PropsWithChildren, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';

import { ApiError } from '@/api/client';
import { deleteUserRecordings, finishRecording } from '@/features/recording/recorder';

import { deleteCurrentAccount, exchangeEmailPassword, exchangeGoogleToken, refreshSession, revokeSession, saveProfile } from './api';
import type { AuthUser, ProfileUpdate, Session } from './dto';
import { clearGoogleSignIn, getGoogleIDToken } from './google';
import { deleteRefreshToken, readRefreshToken, writeRefreshToken } from './session-storage';

type ActiveSession = { user: AuthUser; accessToken: string; expiresAt: number };

type AuthContextValue = {
  session: ActiveSession | null;
  loading: boolean;
  recoveryMessage: string | null;
  accountDeleted: boolean;
  restore: () => Promise<void>;
  signIn: () => Promise<void>;
  signInWithPassword: (email: string, password: string) => Promise<void>;
  updateProfile: (profile: ProfileUpdate) => Promise<AuthUser>;
  withAccessToken: <T>(call: (accessToken: string) => Promise<T>) => Promise<T>;
  signOut: () => Promise<void>;
  deleteAccount: () => Promise<void>;
};

const AuthContext = createContext<AuthContextValue | null>(null);
const refreshEarly = 60_000;

export function AuthProvider({ children }: PropsWithChildren) {
  const [session, setSession] = useState<ActiveSession | null>(null);
  const [loading, setLoading] = useState(true);
  const [recoveryMessage, setRecoveryMessage] = useState<string | null>(null);
  const [accountDeleted, setAccountDeleted] = useState(false);
  const refreshing = useRef<Promise<void> | null>(null);
  const changingAccount = useRef(false);
  const sessionRef = useRef<ActiveSession | null>(null);

  useEffect(() => { sessionRef.current = session; }, [session]);

  const saveSession = useCallback(async (payload: Session) => {
    await writeRefreshToken(payload.refresh_token);
    const next = {
      user: payload.user,
      accessToken: payload.access_token,
      expiresAt: Date.now() + payload.expires_in * 1000,
    };
    sessionRef.current = next;
    setSession(next);
    setRecoveryMessage(null);
    setAccountDeleted(false);
  }, []);

  const restore = useCallback(() => {
    if (changingAccount.current) return Promise.resolve();
    if (!refreshing.current) {
      refreshing.current = (async () => {
        try {
          const token = await readRefreshToken();
          if (token) await saveSession(await refreshSession(token));
          else setRecoveryMessage(null);
        } catch (error) {
          if (error instanceof ApiError && error.status === 401) {
            await deleteRefreshToken().catch(() => undefined);
            await finishRecording().catch(() => undefined); // location stops when the account signs out
            sessionRef.current = null;
            setSession(null);
            setRecoveryMessage('Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.');
          } else {
            setRecoveryMessage('Chưa thể khôi phục phiên đăng nhập. Hãy kiểm tra kết nối rồi thử lại.');
          }
        } finally {
          refreshing.current = null;
          setLoading(false);
        }
      })();
    }
    return refreshing.current;
  }, [saveSession]);

  useEffect(() => { void restore(); }, [restore]);

  useEffect(() => {
    if (!session) return;
    const remaining = session.expiresAt - Date.now();
    const refreshTimer = setTimeout(() => { void restore(); }, Math.max(0, remaining - refreshEarly));
    const expiryTimer = setTimeout(() => {
      setSession((active) => active === session ? null : active);
    }, Math.max(0, remaining));
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active' && session.expiresAt - Date.now() <= refreshEarly) void restore();
    });
    return () => {
      clearTimeout(refreshTimer);
      clearTimeout(expiryTimer);
      subscription.remove();
    };
  }, [restore, session]);

  const finishSignIn = useCallback(async (exchange: () => Promise<Session | null>) => {
    if (changingAccount.current) return;
    changingAccount.current = true;
    try {
      await refreshing.current;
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
  const signInWithPassword = (email: string, password: string) => finishSignIn(() => exchangeEmailPassword(email, password));

  async function updateProfile(profile: ProfileUpdate) {
    if (!session) throw new ApiError(401);
    if (changingAccount.current) throw new Error('An account operation is already running');
    changingAccount.current = true;
    try {
      await refreshing.current;
      const user = await saveProfile(session.accessToken, profile);
      setSession((active) => active?.user.id === user.id ? { ...active, user } : active);
      return user;
    } finally {
      changingAccount.current = false;
      if (Date.now() + refreshEarly >= session.expiresAt) void restore();
    }
  }

  // Runs an API call with a current access token. A 401 response refreshes the session
  // once and retries, so callers only see the error if the session cannot be restored.
  const withAccessToken = useCallback(async <T,>(call: (accessToken: string) => Promise<T>) => {
    if (sessionRef.current && Date.now() + refreshEarly >= sessionRef.current.expiresAt) await restore();
    const active = sessionRef.current;
    if (!active) throw new ApiError(401);
    try {
      return await call(active.accessToken);
    } catch (error) {
      if (!(error instanceof ApiError && error.status === 401)) throw error;
      await restore();
      const restored = sessionRef.current;
      if (!restored || restored.accessToken === active.accessToken) throw error;
      return call(restored.accessToken);
    }
  }, [restore]);

  const signOut = useCallback(async () => {
    if (changingAccount.current) return;
    changingAccount.current = true;
    try {
      await refreshing.current;
      const token = await readRefreshToken();
      if (token) await revokeSession(token);
      await deleteRefreshToken();
      await finishRecording().catch(() => undefined); // location stops when the account signs out
      sessionRef.current = null;
      setSession(null);
      setRecoveryMessage(null);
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
      await refreshing.current;
      await deleteCurrentAccount(session.accessToken);
      await deleteRefreshToken().catch(() => undefined);
      await deleteUserRecordings(session.user.id).catch(() => undefined);
      setRecoveryMessage(null);
      setAccountDeleted(true);
      sessionRef.current = null;
      setSession(null);
      await clearGoogleSignIn().catch(() => undefined);
    } catch (err) {
      refreshAfterFailure = (err instanceof ApiError && err.status === 401)
        || Date.now() + refreshEarly >= session.expiresAt;
      throw err;
    } finally {
      changingAccount.current = false;
      if (refreshAfterFailure) void restore();
    }
  }

  return (
    <AuthContext.Provider value={{ session, loading, recoveryMessage, accountDeleted, restore, signIn, signInWithPassword, updateProfile, withAccessToken, signOut, deleteAccount }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const auth = useContext(AuthContext);
  if (!auth) throw new Error('useAuth requires AuthProvider');
  return auth;
}
