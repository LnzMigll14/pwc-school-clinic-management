import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { loggedOut, mockApi, renderApp, staffUser, studentUser, where } from './util';

afterEach(() => vi.unstubAllGlobals());

test('staff login posts to /api/auth/staff/login and navigates to next', async () => {
  const { calls } = mockApi({ ...loggedOut, 'POST /api/auth/staff/login': [200, { user: staffUser }], 'GET /api/students': [200, { students: [] }] });
  renderApp('/login?next=%2Fstudents');
  await userEvent.type(await screen.findByLabelText('Email'), 'ana@x.test');
  await userEvent.type(screen.getByLabelText('Password'), 'Password123!');
  await userEvent.click(screen.getByRole('button', { name: 'Log in' }));
  await waitFor(() => expect(where()).toBe('/students'));
  expect(calls.find((c) => c.url === '/api/auth/staff/login')!.body).toEqual({ email: 'ana@x.test', password: 'Password123!' });
});

test('student toggle switches fields and posts the student number', async () => {
  const { calls } = mockApi({ ...loggedOut, 'POST /api/auth/student/login': [200, { user: studentUser }], 'GET /api/me/visits': [200, { visits: [], counts: { total: 0, thisMonth: 0 } }], 'GET /api/me/profile': [200, { student: {} }] });
  renderApp('/login');
  await userEvent.click(await screen.findByRole('button', { name: 'Student' }));
  expect(screen.queryByLabelText('Email')).not.toBeInTheDocument();
  await userEvent.type(screen.getByLabelText('Student number'), '2024-00001');
  await userEvent.type(screen.getByLabelText('Password'), 'Password123!');
  await userEvent.click(screen.getByRole('button', { name: 'Log in' }));
  await waitFor(() => expect(where()).toBe('/me'));
  expect(calls.find((c) => c.url === '/api/auth/student/login')!.body).toEqual({ studentNumber: '2024-00001', password: 'Password123!' });
});

test('401 shows Incorrect login details and keeps the email typed', async () => {
  mockApi({ ...loggedOut, 'POST /api/auth/staff/login': [401, { error: { code: 'INVALID_CREDENTIALS', message: 'Incorrect login details' } }] });
  renderApp('/login');
  await userEvent.type(await screen.findByLabelText('Email'), 'ana@x.test');
  await userEvent.type(screen.getByLabelText('Password'), 'wrong-pass');
  await userEvent.click(screen.getByRole('button', { name: 'Log in' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('Incorrect login details');
  expect(screen.getByLabelText('Email')).toHaveValue('ana@x.test');
});

test('next=//evil.com is ignored', async () => {
  mockApi({ ...loggedOut, 'POST /api/auth/staff/login': [200, { user: staffUser }], 'GET /api/dashboard': [200, {}] });
  renderApp('/login?next=%2F%2Fevil.com');
  await userEvent.type(await screen.findByLabelText('Email'), 'ana@x.test');
  await userEvent.type(screen.getByLabelText('Password'), 'Password123!');
  await userEvent.click(screen.getByRole('button', { name: 'Log in' }));
  await waitFor(() => expect(where()).toBe('/'));
});

test('expired=1 explains the session ended', async () => {
  mockApi(loggedOut);
  renderApp('/login?expired=1');
  expect(await screen.findByText('Your session ended. Please log in again.')).toBeInTheDocument();
});

test('change password blocks a mismatched confirm without calling the API', async () => {
  const { calls } = mockApi({ 'GET /api/auth/me': [200, { user: { ...staffUser, mustChangePassword: true } }] });
  renderApp('/change-password');
  await userEvent.type(await screen.findByLabelText('Current password'), 'TempPass1234');
  await userEvent.type(screen.getByLabelText('New password'), 'BrandNew456!');
  await userEvent.type(screen.getByLabelText('Confirm new password'), 'BrandNew456?');
  await userEvent.click(screen.getByRole('button', { name: 'Change password' }));
  expect(await screen.findByText("Passwords don't match")).toBeInTheDocument();
  expect(calls.some((c) => c.url === '/api/auth/change-password')).toBe(false);
});

test('change password success refreshes the user and goes to next', async () => {
  let changed = false;
  mockApi({
    'GET /api/auth/me': () => [200, { user: { ...staffUser, mustChangePassword: !changed } }],
    'POST /api/auth/change-password': () => ((changed = true), [204]),
    'GET /api/students': [200, { students: [] }],
  });
  renderApp('/change-password?next=%2Fstudents');
  await userEvent.type(await screen.findByLabelText('Current password'), 'TempPass1234');
  await userEvent.type(screen.getByLabelText('New password'), 'BrandNew456!');
  await userEvent.type(screen.getByLabelText('Confirm new password'), 'BrandNew456!');
  await userEvent.click(screen.getByRole('button', { name: 'Change password' }));
  await waitFor(() => expect(where()).toBe('/students'));
});
