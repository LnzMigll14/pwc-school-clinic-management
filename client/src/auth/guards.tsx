import type { ReactNode } from 'react';
import { Loading } from '../components/Skeleton';
import { Navigate, useLocation, useSearchParams } from 'react-router';
import type { User } from '../lib/types';
import { useAuth } from './AuthProvider';

export const homeFor = (user: User) => (user.role === 'staff' ? '/' : '/me');

/** Only same-site paths are allowed as a post-login destination. */
// Browsers read /\host like //host, so a backslash after the first slash is refused too.
export const safeNext = (next: string | null) => (next && /^\/(?![/\\])/.test(next) ? next : null);

function Gate({ role, children }: { role: 'staff' | 'student' | 'any'; children: ReactNode }) {
  const { user, loading } = useAuth();
  const { pathname, search } = useLocation();
  if (loading) return <Loading className="min-h-screen" />;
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
  const [params] = useSearchParams();
  if (loading) return <Loading className="min-h-screen" />;
  // Re-renders right after login sets the user, so it must honour ?next= too.
  if (user && !user.mustChangePassword) return <Navigate to={safeNext(params.get('next')) ?? homeFor(user)} replace />;
  return <>{children}</>;
}

export function HomeRedirect() {
  const { user, loading } = useAuth();
  if (loading) return null;
  return <Navigate to={user ? homeFor(user) : '/login'} replace />;
}
