import { createContext, startTransition, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router';
import { useQueryClient } from '@tanstack/react-query';
import { api, setOnPasswordChangeRequired, setOnUnauthenticated } from '../lib/api';
import type { User } from '../lib/types';

export interface AuthValue {
  user: User | null;
  loading: boolean;
  loginStaff(email: string, password: string): Promise<User>;
  loginStudent(studentNumber: string, password: string): Promise<User>;
  logout(): Promise<void>;
  refresh(): Promise<void>;
}

export const AuthContext = createContext<AuthValue | null>(null);

export function useAuth(): AuthValue {
  const v = useContext(AuthContext);
  if (!v) throw new Error('useAuth must be used inside AuthProvider');
  return v;
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const refresh = useCallback(async () => {
    try {
      setUser((await api<{ user: User }>('/api/auth/me')).user);
    } catch {
      setUser(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  useEffect(() => {
    // The router navigates inside a transition; clearing the user in the same transition stops the guard's
    // own redirect (to /login?next=…) from rendering first and overwriting ?expired=1.
    setOnUnauthenticated(() => {
      queryClient.clear();
      startTransition(() => {
        setUser(null);
        navigate('/login?expired=1', { replace: true });
      });
    });
    setOnPasswordChangeRequired(() => refresh()); // the guard then sends them to /change-password?next=…
    return () => {
      setOnUnauthenticated(null);
      setOnPasswordChangeRequired(null);
    };
  }, [navigate, queryClient, refresh]);

  const value = useMemo<AuthValue>(
    () => ({
      user,
      loading,
      refresh,
      async loginStaff(email, password) {
        const { user } = await api<{ user: User }>('/api/auth/staff/login', { body: { email, password } });
        setUser(user);
        return user;
      },
      async loginStudent(studentNumber, password) {
        const { user } = await api<{ user: User }>('/api/auth/student/login', { body: { studentNumber, password } });
        setUser(user);
        return user;
      },
      async logout() {
        await api('/api/auth/logout', { body: {} }).catch(() => {});
        queryClient.clear();
        startTransition(() => {
          setUser(null);
          navigate('/login', { replace: true });
        });
      },
    }),
    [user, loading, refresh, navigate, queryClient],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
