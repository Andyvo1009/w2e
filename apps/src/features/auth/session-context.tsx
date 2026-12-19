import { createContext, type PropsWithChildren, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';

import { AuthAPIError, type AuthUser, exchangeGoogleToken, refreshSession, revokeSession, type Session } from './api';
import { clearGoogleSignIn, getGoogleIDToken } from './google';
import { deleteRefreshToken, readRefreshToken, writeRefreshToken } from './session-storage';

type ActiveSession = { user: AuthUser; accessToken: string; expiresAt: number };

type AuthContextValue = {
  session: ActiveSession | null;
  loading: boolean;
  recoveryMessage: string | null;
  restore: () => Promise<void>;
  signIn: () => Promise<void>;
  signOut: () => Promise<void>;
};

const AuthContext = createContext<AuthContextValue | null>(null);
const refreshEarly = 60_000;

export function AuthProvider({ children }: PropsWithChildren) {
  const [session, setSession] = useState<ActiveSession | null>(null);
  const [loading, setLoading] = useState(true);
  const [recoveryMessage, setRecoveryMessage] = useState<string | null>(null);
  const refreshing = useRef<Promise<void> | null>(null);
  const changingAccount = useRef(false);

  const saveSession = useCallback(async (payload: Session) => {
    await writeRefreshToken(payload.refresh_token);
    setSession({
      user: payload.user,
      accessToken: payload.access_token,
      expiresAt: Date.now() + payload.expires_in * 1000,
    });
    setRecoveryMessage(null);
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
          if (error instanceof AuthAPIError && error.status === 401) {
            await deleteRefreshToken().catch(() => undefined);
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

  const signIn = useCallback(async () => {
    if (changingAccount.current) return;
    changingAccount.current = true;
    try {
      await refreshing.current;
      const token = await getGoogleIDToken();
      if (token) await saveSession(await exchangeGoogleToken(token));
    } finally {
      changingAccount.current = false;
    }
  }, [saveSession]);

  const signOut = useCallback(async () => {
    if (changingAccount.current) return;
    changingAccount.current = true;
    try {
      await refreshing.current;
      const token = await readRefreshToken();
      if (token) await revokeSession(token);
      await deleteRefreshToken();
      setSession(null);
      setRecoveryMessage(null);
      await clearGoogleSignIn().catch(() => undefined);
    } finally {
      changingAccount.current = false;
    }
  }, []);

  return (
    <AuthContext.Provider value={{ session, loading, recoveryMessage, restore, signIn, signOut }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const auth = useContext(AuthContext);
  if (!auth) throw new Error('useAuth requires AuthProvider');
  return auth;
}
