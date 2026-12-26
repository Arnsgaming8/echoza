import { createContext, useContext, useState, useEffect, ReactNode } from 'react';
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
  login: (user: User) => void;
  logout: () => void;
  updateUser: (updates: Partial<User>) => void;
  isAuthenticated: boolean;
  authLoading: boolean;
  authGeneration: number;
}

const AuthContext = createContext<AuthContextType>({
  user: null,
  login: () => {},
  logout: () => {},
  updateUser: () => {},
  isAuthenticated: false,
  authLoading: true,
  authGeneration: 0,
});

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
  const [user, setUser] = useState<User | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [authGeneration, setAuthGeneration] = useState(0);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      let result = await fetchMe();
      if (!cancelled && result.unauthorized) {
        result = await refreshSession();
        if (!cancelled && result.user) {
          const verified = await fetchMe();
          if (verified.user) result = verified;
        }
      }
      if (cancelled) return;
      if (result.user) setUser(result.user);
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
      } else if (result.unauthorized) {
        setUser(null);
        setAuthGeneration(g => g + 1);
      }
    };
    const timer = setInterval(refresh, 20 * 60 * 1000);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [user?.id]);

  const login = (newUser: User) => {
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
      value={{ user, login, logout, updateUser, isAuthenticated: !!user, authLoading, authGeneration }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}
