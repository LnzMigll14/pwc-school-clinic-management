import { screen, waitFor } from '@testing-library/react';
import { safeNext } from '../src/auth/guards';
import { mockApi, renderApp, staffUser, where } from './util';

test('a 401 mid-use lands on login with "Please log in again"', async () => {
  let loggedIn = true;
  mockApi({
    'GET /api/auth/me': () => (loggedIn ? [200, { user: staffUser }] : [401, { error: { code: 'UNAUTHENTICATED', message: 'Please log in' } }]),
    'GET /api/visits?status=open': [200, { visits: [], total: 0 }],
    'GET /api/students': () => {
      loggedIn = false;
      return [401, { error: { code: 'UNAUTHENTICATED', message: 'Please log in' } }];
    },
  });
  renderApp('/students');
  expect(await screen.findByText(/Please log in again/)).toBeInTheDocument();
  expect(where()).toMatch(/^\/login\?expired=1/);
});

test('a password reset mid-session sends the user to change password, then back', async () => {
  let mustChange = false;
  mockApi({
    'GET /api/auth/me': () => [200, { user: { ...staffUser, mustChangePassword: mustChange } }],
    'GET /api/visits?status=open': [200, { visits: [], total: 0 }],
    'GET /api/students': () => {
      mustChange = true;
      return [403, { error: { code: 'PASSWORD_CHANGE_REQUIRED', message: 'You must change your password first' } }];
    },
  });
  renderApp('/students');
  await waitFor(() => expect(where()).toBe('/change-password?next=%2Fstudents'));
});

test('safeNext rejects backslash and protocol-relative paths', () => {
  expect(safeNext('/\\evil.com')).toBeNull();
  expect(safeNext('//evil.com')).toBeNull();
  expect(safeNext('/students/1')).toBe('/students/1');
});
