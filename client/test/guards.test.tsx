import { render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, useLocation } from 'react-router';
import { AppRoutes } from '../src/App';
import { AuthContext, type AuthValue } from '../src/auth/AuthProvider';
import type { User } from '../src/lib/types';

function Where() {
  const l = useLocation();
  return <output data-testid="where">{l.pathname + l.search}</output>;
}

const staff: User = { _id: 's1', role: 'staff', name: 'Ana Santos', title: 'Nurse', email: 'a@x', mustChangePassword: false, active: true };
afterEach(() => vi.unstubAllGlobals());

const student: User = { _id: 'u1', role: 'student', name: 'Maria Santos', studentNumber: '2024-00001', mustChangePassword: false, active: true };

function renderAt(path: string, user: User | null) {
  const value: AuthValue = { user, loading: false, loginStaff: vi.fn(), loginStudent: vi.fn(), logout: vi.fn(), refresh: vi.fn() };
  vi.stubGlobal('fetch', vi.fn(() => new Promise(() => {}))); // pages stay loading
  render(
    <QueryClientProvider client={new QueryClient()}>
      <AuthContext.Provider value={value}>
        <MemoryRouter initialEntries={[path]}>
          <AppRoutes />
          <Where />
        </MemoryRouter>
      </AuthContext.Provider>
    </QueryClientProvider>,
  );
  return screen.getByTestId('where').textContent;
}

test('no user on /students goes to login with next', () => {
  expect(renderAt('/students', null)).toBe('/login?next=%2Fstudents');
});

test('mustChangePassword user on /students/123 goes to change-password with next', () => {
  expect(renderAt('/students/123', { ...staff, mustChangePassword: true })).toBe('/change-password?next=%2Fstudents%2F123');
});

test('student on a staff page goes to /me', () => {
  expect(renderAt('/', student)).toBe('/me');
});

test('staff on /me goes to /', () => {
  expect(renderAt('/me', staff)).toBe('/');
});

test('logged-in staff on /login goes home', () => {
  expect(renderAt('/login', staff)).toBe('/');
});

test('unknown path sends a student home', () => {
  expect(renderAt('/nope', student)).toBe('/me');
});
