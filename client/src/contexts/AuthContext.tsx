import { createContext, useContext, useState, useEffect, useRef, ReactNode } from 'react';
import { useLocation } from 'react-router-dom';
import { apiUrl } from '../utils/api';

interface User {
  id: string;
  username: string;
  avatar: string;
  email?: string;
  online: boolean;
}

interface AuthContextType {
  user: User | null;
  login: (user: User, redirectTo?: string) => void;
  logout: () => void;
  updateUser: (updates: Partial<User>) => void;
  isAuthenticated: boolean;
  authLoading: boolean;
  authGeneration: number;
  postAuthRedirect: string | null;
}

const AuthContext = createContext<AuthContextType>({
  user: null,
  login: () => {},
  logout: () => {},
  updateUser: () => {},
  isAuthenticated: false,
  authLoading: true,
  authGeneration: 0,
  postAuthRedirect: null,
});

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

async function fetchMe(): Promise<{ user: User | null; unauthorized: boolean }> {
  try {
    const res = await fetch(apiUrl('/api/users/me'), { credentials: 'same-origin' });
    if (res.status === 401) return { user: null, unauthorized: true };
    if (!res.ok) return { user: null, unauthorized: false };
    const data = await res.json();
    return { user: data?.id ? data : null, unauthorized: false };
  } catch {
    return { user: null, unauthorized: false };
  }
}

async function refreshSession(): Promise<{ user: User | null; unauthorized: boolean }> {
  try {
    const res = await fetch(apiUrl('/api/auth/refresh'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'same-origin',
      body: '{}',
    });
    if (res.status === 401 || res.status === 403) {
      return { user: null, unauthorized: true };
    }
    if (!res.ok) return { user: null, unauthorized: false };
    const data = await res.json();
    return { user: data?.user ?? null, unauthorized: false };
  } catch {
    return { user: null, unauthorized: false };
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const location = useLocation();
  const [user, setUser] = useState<User | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [authGeneration, setAuthGeneration] = useState(0);
  const [postAuthRedirect, setPostAuthRedirect] = useState<string | null>(null);
  const authRedirectOriginRef = useRef<string | null>(null);

  useEffect(() => {
    if (!postAuthRedirect || authRedirectOriginRef.current === null) return;
    const here = location.pathname + location.search;
    if (here !== authRedirectOriginRef.current) {
      setPostAuthRedirect(null);
      authRedirectOriginRef.current = null;
    }
  }, [location.pathname, location.search, postAuthRedirect]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      let foundUser: User | null = null;
      let done = false;
      for (let attempt = 0; attempt < 4 && !cancelled && !done; attempt += 1) {
        const me = await fetchMe();
        if (me.user) {
          foundUser = me.user;
          done = true;
          break;
        }
        if (me.unauthorized) {
          const refreshed = await refreshSession();
          if (refreshed.user) {
            const verified = await fetchMe();
            if (verified.user) {
              foundUser = verified.user;
              done = true;
              break;
            }
            if (verified.unauthorized) done = true;
          } else if (refreshed.unauthorized) {
            // Another tab may have rotated the shared cookie. Retry once before
            // treating the session as signed out.
            await sleep(400);
            const retryMe = await fetchMe();
            if (retryMe.user) {
              foundUser = retryMe.user;
              done = true;
              break;
            }
            if (retryMe.unauthorized) done = true;
          }
        }
        if (attempt < 3 && !cancelled) await sleep(700 * (attempt + 1));
      }
      if (cancelled) return;
      if (foundUser) setUser(foundUser);
      setAuthLoading(false);
    })();
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    if (!user) return;
    let cancelled = false;
    const refresh = async () => {
      if (cancelled) return;
      const result = await refreshSession();
      if (cancelled) return;
      if (result.user) {
        setUser(prev => prev ? { ...prev, ...result.user! } : result.user);
        return;
      }
      if (result.unauthorized) {
        // Give a concurrent tab's rotation a moment, then re-check the session
        // before clearing local auth state. Cookies are not cleared here.
        await sleep(400);
        if (cancelled) return;
        const me = await fetchMe();
        if (cancelled) return;
        if (me.user) {
          setUser(prev => prev ? { ...prev, ...me.user! } : me.user);
        } else if (me.unauthorized) {
          setUser(null);
          setAuthGeneration(g => g + 1);
        }
      }
    };
    const timer = setInterval(refresh, 24 * 60 * 60 * 1000);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [user?.id]);

  const login = (newUser: User, redirectTo?: string) => {
    authRedirectOriginRef.current = location.pathname + location.search;
    setPostAuthRedirect(redirectTo ?? null);
    setUser(newUser);
    setAuthLoading(false);
    setAuthGeneration(g => g + 1);
  };

  useEffect(() => {
    if ('serviceWorker' in navigator && navigator.serviceWorker.controller) {
      navigator.serviceWorker.controller.postMessage({
        type: 'heartbeat-token',
        token: user ? 'cookie-session' : '',
      });
    }
  }, [user?.id]);

  const logout = () => {
    if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
      void (async () => {
        try {
          const reg = (await navigator.serviceWorker.getRegistration().catch(() => null)) ?? null;
          if (reg) {
            const sub = await reg.pushManager.getSubscription().catch(() => null);
            if (sub) {
              const endpoint = sub.endpoint;
              const cleanupFetch = endpoint
                ? fetch(apiUrl('/api/push/unsubscribe'), {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    credentials: 'same-origin',
                    body: JSON.stringify({ endpoint }),
                    keepalive: true,
                  }).catch(() => {})
                : Promise.resolve();
              await sub.unsubscribe().catch(() => {});
              await cleanupFetch;
            }
          }
        } catch {
          // Best effort cleanup only.
        }
        try {
          await fetch(apiUrl('/api/auth/logout'), {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            credentials: 'same-origin',
            body: '{}',
            keepalive: true,
          });
        } catch {
          // Cookies clear on the server response; local state is already cleared.
        }
      })();
    } else {
      void fetch(apiUrl('/api/auth/logout'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: '{}',
        keepalive: true,
      }).catch(() => {});
    }

    setPostAuthRedirect(null);
    authRedirectOriginRef.current = null;
    setUser(null);
    setAuthLoading(false);
    setAuthGeneration(g => g + 1);
    localStorage.removeItem('echoza-token');
    localStorage.removeItem('echoza-refresh-token');
    try { localStorage.removeItem('echoza-message-outbox'); } catch { }
  };

  const updateUser = (updates: Partial<User>): void => {
    setUser(prev => (prev ? { ...prev, ...updates } : null));
  };

  return (
    <AuthContext.Provider
      value={{ user, login, logout, updateUser, isAuthenticated: !!user, authLoading, authGeneration, postAuthRedirect }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}
