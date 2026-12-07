import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router';
import { useQueryClient } from '@tanstack/react-query';
import { api, setOnUnauthenticated } from '../lib/api';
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
    setOnUnauthenticated(() => {
      setUser(null);
      queryClient.clear();
      navigate('/login?expired=1', { replace: true });
    });
    return () => setOnUnauthenticated(null);
  }, [navigate, queryClient]);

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
        setUser(null);
        queryClient.clear();
        navigate('/login', { replace: true });
      },
    }),
    [user, loading, refresh, navigate, queryClient],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
