import userEvent from '@testing-library/user-event';
import { screen } from '@testing-library/react';
import { mockApi, renderApp, studentUser, type Routes } from './util';

const profile = {
  _id: 'st1',
  studentNumber: '2024-00001',
  firstName: 'Maria',
  lastName: 'Santos',
  sex: 'F',
  birthDate: '2006-03-14T00:00:00.000Z',
  program: 'BS Nursing',
  yearLevel: 3,
  guardian: { name: 'Rosa Santos', relationship: 'Mother', phone: '0918' },
  allergies: ['Mefenamic acid'],
  conditions: [],
};
const base = { student: 'st1', handledBy: { _id: 'n1', name: 'Ana Santos', title: 'Nurse' }, complaintText: 'x' };
const visits = [
  { ...base, _id: 'v2', timeIn: '2026-12-07T02:55:00Z', complaintCategory: 'dysmenorrhea', assessment: 'Primary dysmenorrhea', status: 'open' },
  { ...base, _id: 'v1', timeIn: '2026-11-18T03:02:00Z', complaintCategory: 'fever', status: 'voided', voidReason: 'Entered for the wrong student' },
];

function setup(list = visits, extra: Routes = {}) {
  return mockApi({
    'GET /api/auth/me': [200, { user: studentUser }],
    'GET /api/me/profile': [200, { student: profile }],
    'GET /api/me/visits': [200, { visits: list, counts: { total: list.length, thisMonth: 1 } }],
    ...extra,
  });
}

test('shows first name greeting and allergy', async () => {
  setup();
  renderApp('/me');
  expect(await screen.findByRole('heading', { name: 'Hi, Maria' })).toBeInTheDocument();
  expect(screen.getByText(/Allergy on file: Mefenamic acid/)).toBeInTheDocument();
  expect(await screen.findByText('In clinic')).toBeInTheDocument();
  expect(screen.getByText('Primary dysmenorrhea')).toBeInTheDocument();
});

test('voided visit is struck through with the explanation', async () => {
  setup();
  renderApp('/me');
  expect(await screen.findByText('Entered by mistake. Not part of your record.')).toBeInTheDocument();
  expect(screen.getByText('Fever')).toHaveClass('line-through');
  expect(screen.queryByText(/wrong student/)).not.toBeInTheDocument();
});

test('no visits shows the empty message', async () => {
  setup([]);
  renderApp('/me');
  expect(await screen.findByText("You haven't visited the clinic yet.")).toBeInTheDocument();
});

test('renders no staff navigation', async () => {
  setup();
  renderApp('/me');
  await screen.findByRole('heading', { name: 'Hi, Maria' });
  expect(screen.queryByRole('navigation', { name: 'Main' })).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: /Edit|Void|Close visit/ })).not.toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Log out' })).toBeInTheDocument();
});

test('student can open the change password page, and Back returns to their records', async () => {
  setup();
  renderApp('/me');
  await userEvent.click(await screen.findByRole('link', { name: 'Change password' }));
  expect(await screen.findByRole('heading', { name: 'Change your password' })).toBeInTheDocument();
  await userEvent.click(screen.getByRole('link', { name: 'Back' }));
  expect(await screen.findByRole('heading', { name: 'Hi, Maria' })).toBeInTheDocument();
});
