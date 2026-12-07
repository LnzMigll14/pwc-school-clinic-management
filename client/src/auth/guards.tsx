import type { ReactNode } from 'react';
import { Navigate, useLocation } from 'react-router';
import type { User } from '../lib/types';
import { useAuth } from './AuthProvider';

export const homeFor = (user: User) => (user.role === 'staff' ? '/' : '/me');

/** Only same-site paths are allowed as a post-login destination. */
export const safeNext = (next: string | null) => (next && next.startsWith('/') && !next.startsWith('//') ? next : null);

function Gate({ role, children }: { role: 'staff' | 'student' | 'any'; children: ReactNode }) {
  const { user, loading } = useAuth();
  const { pathname, search } = useLocation();
  if (loading) return <p className="p-10 text-muted">Loading…</p>;
  const here = encodeURIComponent(pathname + search);
  if (!user) return <Navigate to={`/login?next=${here}`} replace />;
  if (user.mustChangePassword && pathname !== '/change-password') return <Navigate to={`/change-password?next=${here}`} replace />;
  if (role !== 'any' && user.role !== role) return <Navigate to={homeFor(user)} replace />;
  return <>{children}</>;
}

export const RequireStaff = ({ children }: { children: ReactNode }) => <Gate role="staff">{children}</Gate>;
export const RequireStudent = ({ children }: { children: ReactNode }) => <Gate role="student">{children}</Gate>;
export const RequireUser = ({ children }: { children: ReactNode }) => <Gate role="any">{children}</Gate>;

export function RequireGuest({ children }: { children: ReactNode }) {
  const { user, loading } = useAuth();
  if (loading) return <p className="p-10 text-muted">Loading…</p>;
  if (user && !user.mustChangePassword) return <Navigate to={homeFor(user)} replace />;
  return <>{children}</>;
}

export function HomeRedirect() {
  const { user, loading } = useAuth();
  if (loading) return null;
  return <Navigate to={user ? homeFor(user) : '/login'} replace />;
}
