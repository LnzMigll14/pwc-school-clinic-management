import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { mockApi, renderApp, staffUser, where, type Routes } from './util';

const maria = {
  _id: 'st1',
  studentNumber: '2023-00777',
  firstName: 'Maria',
  lastName: 'Santos',
  sex: 'F',
  birthDate: '2006-03-14T00:00:00.000Z',
  program: 'BS Nursing',
  yearLevel: 3,
  guardian: { name: 'Rosa Santos', relationship: 'Mother', phone: '0918' },
  allergies: ['Mefenamic acid'],
  conditions: ['Asthma'],
};
const openVisit = {
  _id: 'v1',
  student: { _id: 'st1', studentNumber: '2023-00777', firstName: 'Maria', lastName: 'Santos' },
  handledBy: { _id: 'n1', name: 'Ana Santos', title: 'Nurse' },
  timeIn: '2026-12-07T02:55:00Z',
  complaintCategory: 'dysmenorrhea',
  complaintText: 'Severe cramps',
  vitals: { temperatureC: 36.9 },
  assessment: 'Primary dysmenorrhea',
  status: 'open',
};

function setup(extra: Routes = {}) {
  return mockApi({
    'GET /api/auth/me': [200, { user: staffUser }],
    'GET /api/visits?status=open': [200, { visits: [], total: 0 }],
    'GET /api/students/st1': [200, { student: maria, account: { active: true } }],
    'GET /api/students/st1/visits': [200, { visits: [], counts: { total: 0, thisMonth: 0 } }],
    'GET /api/visits/v1': [200, { visit: openVisit }],
    ...extra,
  });
}

const save = () => screen.getByRole('button', { name: /^Save/ });
async function fillRequired() {
  await userEvent.click(await screen.findByRole('button', { name: 'Headache' }));
  await userEvent.type(screen.getByLabelText(/Describe it/), 'Headache since morning');
}

test('save is disabled until category and description are filled', async () => {
  setup();
  renderApp('/visits/new?student=st1');
  await userEvent.click(await screen.findByRole('button', { name: 'Headache' }));
  expect(save()).toBeDisabled();
  await userEvent.type(screen.getByLabelText(/Describe it/), 'Since morning');
  expect(save()).toBeEnabled();
});

test('temperature 368 shows the range error and blocks save', async () => {
  const { calls } = setup();
  renderApp('/visits/new?student=st1');
  await fillRequired();
  await userEvent.type(screen.getByLabelText('Temp °C'), '368');
  await userEvent.click(save());
  expect(screen.getByLabelText('Temp °C')).toHaveAccessibleDescription('Check this: 30–45');
  expect(calls.some((c) => c.method === 'POST')).toBe(false);
});

test('Referred requires a referral note', async () => {
  const { calls } = setup();
  renderApp('/visits/new?student=st1');
  await fillRequired();
  await userEvent.click(screen.getByRole('button', { name: 'Referred' }));
  await userEvent.click(save());
  expect(screen.getByLabelText(/Referral note/)).toHaveAccessibleDescription('Add a referral note');
  expect(calls.some((c) => c.method === 'POST')).toBe(false);
});

test('button label changes with outcome', async () => {
  setup();
  renderApp('/visits/new?student=st1');
  await fillRequired();
  expect(save()).toHaveTextContent('Save as open visit');
  await userEvent.click(screen.getByRole('button', { name: 'Sent home' }));
  expect(save()).toHaveTextContent('Save and close visit');
});

test('double click creates one visit', async () => {
  const { calls } = setup({ 'POST /api/visits': [201, { visit: { ...openVisit, _id: 'v9' } }] });
  renderApp('/visits/new?student=st1');
  await fillRequired();
  await userEvent.dblClick(save());
  await waitFor(() => expect(where()).toBe('/students/st1?open=v9'));
  expect(calls.filter((c) => c.method === 'POST')).toHaveLength(1);
  expect(calls.find((c) => c.method === 'POST')!.body).toEqual({ studentId: 'st1', complaintCategory: 'headache', complaintText: 'Headache since morning' });
});

test('400 details path vitals.pulse shows under Pulse', async () => {
  setup({ 'POST /api/visits': [400, { error: { code: 'VALIDATION_ERROR', message: 'Check the highlighted fields', details: [{ path: 'vitals.pulse', message: 'Must be a whole number' }] } }] });
  renderApp('/visits/new?student=st1');
  await fillRequired();
  await userEvent.type(screen.getByLabelText('Pulse'), '88');
  await userEvent.click(save());
  await waitFor(() => expect(screen.getByLabelText('Pulse')).toHaveAccessibleDescription('Must be a whole number'));
});

test('edit sends only changed fields', async () => {
  const { calls } = setup({ 'PATCH /api/visits/v1': (body) => [200, { visit: { ...openVisit, ...body } }] });
  renderApp('/visits/v1/edit');
  const assessment = await screen.findByLabelText('Assessment');
  await waitFor(() => expect(assessment).toHaveValue('Primary dysmenorrhea'));
  await userEvent.clear(assessment);
  await userEvent.type(assessment, 'Dysmenorrhea, moderate');
  await userEvent.click(save());
  await waitFor(() => expect(calls.find((c) => c.method === 'PATCH')?.body).toEqual({ assessment: 'Dysmenorrhea, moderate' }));
});

test('a voided visit cannot be edited', async () => {
  setup({ 'GET /api/visits/v1': [200, { visit: { ...openVisit, status: 'voided', voidReason: 'Wrong student' } }] });
  renderApp('/visits/v1/edit');
  expect(await screen.findByText("This visit was voided and can't be edited.")).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: /^Save/ })).not.toBeInTheDocument();
});
