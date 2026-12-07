import { cleanup, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { mockApi, renderApp, staffUser, where, type Routes } from './util';

const maria = {
  _id: 'st1',
  studentNumber: '2023-00777',
  firstName: 'Maria',
  middleName: 'Abad',
  lastName: 'Santos',
  sex: 'F',
  birthDate: '2006-03-14T00:00:00.000Z',
  program: 'BS Nursing',
  yearLevel: 3,
  contactNumber: '09175550142',
  guardian: { name: 'Rosa Santos', relationship: 'Mother', phone: '09185550199', email: 'rosa@example.com' },
  allergies: ['Mefenamic acid'],
  conditions: ['Asthma'],
};
const nurse = { _id: 'n1', name: 'Ramon Villanueva', title: 'Nurse' };
const closedVisit = {
  _id: 'v1',
  student: 'st1',
  handledBy: nurse,
  timeIn: '2026-12-02T01:12:00Z',
  timeOut: '2026-12-02T01:40:00Z',
  complaintCategory: 'headache',
  complaintText: 'Headache since morning',
  assessment: 'Tension headache',
  outcome: 'back_to_class',
  status: 'closed',
};
const history = (visits: unknown[] = [closedVisit]) => [200, { visits, counts: { total: visits.length, thisMonth: visits.length } }] as [number, unknown];

function setup(extra: Routes = {}, student = maria) {
  return mockApi({
    'GET /api/auth/me': [200, { user: staffUser }],
    'GET /api/visits?status=open': [200, { visits: [], total: 0 }],
    'GET /api/students/st1': [200, { student, account: { active: true } }],
    'GET /api/students/st1/visits': history(),
    ...extra,
  });
}

test('search debounces and lists results with allergy chip', async () => {
  const { calls } = setup({ 'GET /api/students': (_b, url) => [200, { students: url.endsWith('q=santos') ? [maria] : [] }] });
  renderApp('/students');
  expect(await screen.findByText('Recently updated')).toBeInTheDocument();
  await userEvent.type(screen.getByRole('searchbox', { name: 'Search students' }), 'santos');
  expect(await screen.findByText('Maria Santos')).toBeInTheDocument();
  expect(screen.getByText('Allergy: Mefenamic acid')).toBeInTheDocument();
  const searches = calls.filter((c) => c.url.startsWith('/api/students?q=')).map((c) => c.url);
  expect(searches).toEqual(['/api/students?q=', '/api/students?q=santos']);
});

test('profile shows allergy box first when allergies exist and hides it when none', async () => {
  setup();
  renderApp('/students/st1');
  const box = await screen.findByText(/⚠ Allergy: Mefenamic acid/);
  const program = screen.getByText('Program');
  expect(box.compareDocumentPosition(program) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  cleanup();
  setup({}, { ...maria, allergies: [] });
  renderApp('/students/st1');
  await screen.findByText('Program');
  expect(screen.queryByText(/Allergy:/)).not.toBeInTheDocument();
});

test('a student with no visits shows "No visits yet"', async () => {
  setup({ 'GET /api/students/st1/visits': history([]) });
  renderApp('/students/st1');
  expect(await screen.findByText('No visits yet')).toBeInTheDocument();
});

test('expanding a visit loads and shows its edit history', async () => {
  const { calls } = setup({
    'GET /api/audit?entityType=visit&entityId=v1': [
      200,
      { entries: [{ _id: 'a1', actor: nurse, action: 'update', changes: { assessment: { from: 'Headache', to: 'Tension headache' } }, at: '2026-12-02T02:05:00Z' }] },
    ],
  });
  renderApp('/students/st1');
  const toggle = await screen.findByRole('button', { name: /Headache since morning/ });
  expect(calls.some((c) => c.url.startsWith('/api/audit'))).toBe(false);
  await userEvent.click(toggle);
  expect(await screen.findByText(/Nurse Ramon Villanueva changed assessment: “Headache” → “Tension headache”/)).toBeInTheDocument();
});

test('void requires a reason of at least 3 characters', async () => {
  const { calls } = setup({ 'POST /api/visits/v1/void': [200, { visit: { ...closedVisit, status: 'voided' } }] });
  renderApp('/students/st1');
  await userEvent.click(await screen.findByRole('button', { name: 'Void' }));
  const dialog = screen.getByRole('dialog');
  await userEvent.type(within(dialog).getByLabelText('Reason'), 'ab');
  await userEvent.click(within(dialog).getByRole('button', { name: 'Void visit' }));
  expect(within(dialog).getByText('Give a reason (at least 3 characters)')).toBeInTheDocument();
  expect(calls.some((c) => c.method === 'POST')).toBe(false);
  await userEvent.type(within(dialog).getByLabelText('Reason'), 'c');
  await userEvent.click(within(dialog).getByRole('button', { name: 'Void visit' }));
  await waitFor(() => expect(calls.find((c) => c.method === 'POST')?.body).toEqual({ reason: 'abc' }));
});

async function fillNewStudent() {
  const type = (label: string, v: string) => userEvent.type(screen.getByLabelText(label), v);
  await screen.findByLabelText('Student number'); // page renders after the auth check
  await type('Student number', '2026-00042');
  await type('First name', 'Juan');
  await type('Last name', 'Dela Cruz');
  await userEvent.selectOptions(screen.getByLabelText('Sex'), 'M');
  await type('Birth date', '2007-01-15');
  await type('Program', 'BSIT');
  await userEvent.selectOptions(screen.getByLabelText('Year level'), '1');
  await type('Guardian name', 'Ana Dela Cruz');
  await type('Relationship', 'Mother');
  await type('Guardian phone', '09170000000');
}

test('create student shows the temp password once', async () => {
  const { calls } = setup({
    'POST /api/students': [201, { student: { ...maria, _id: 'st9' }, account: { tempPassword: 'Xk3-pQ9-tR2w' } }],
    'GET /api/students/st9': [200, { student: { ...maria, _id: 'st9' }, account: { active: true } }],
    'GET /api/students/st9/visits': history([]),
  });
  renderApp('/students/new');
  await fillNewStudent();
  await userEvent.type(screen.getByLabelText('Allergies'), 'Penicillin{Enter}');
  await userEvent.click(screen.getByRole('button', { name: 'Create student' }));
  const dialog = await screen.findByRole('dialog');
  expect(within(dialog).getByText('Xk3-pQ9-tR2w')).toBeInTheDocument();
  const body = calls.find((c) => c.method === 'POST')!.body;
  expect(body).toMatchObject({ studentNumber: '2026-00042', yearLevel: 1, allergies: ['Penicillin'], guardian: { phone: '09170000000' } });
  await userEvent.click(within(dialog).getByRole('button', { name: 'Done' }));
  await waitFor(() => expect(where()).toBe('/students/st9'));
  expect(screen.queryByText('Xk3-pQ9-tR2w')).not.toBeInTheDocument();
});

test('400 with guardian.phone detail shows the error under Guardian phone and keeps input', async () => {
  setup({
    'POST /api/students': [400, { error: { code: 'VALIDATION_ERROR', message: 'Check the highlighted fields', details: [{ path: 'guardian.phone', message: 'Enter a phone number' }] } }],
  });
  renderApp('/students/new');
  await fillNewStudent();
  await userEvent.click(screen.getByRole('button', { name: 'Create student' }));
  const phone = screen.getByLabelText('Guardian phone');
  await waitFor(() => expect(phone).toHaveAccessibleDescription('Enter a phone number'));
  expect(phone).toHaveAttribute('aria-invalid', 'true');
  expect(screen.getByLabelText('First name')).toHaveValue('Juan');
});

test('edit sends only changed fields', async () => {
  const { calls } = setup({ 'PATCH /api/students/st1': (body) => [200, { student: { ...maria, ...body } }] });
  renderApp('/students/st1/edit');
  const program = await screen.findByLabelText('Program');
  await waitFor(() => expect(program).toHaveValue('BS Nursing'));
  await userEvent.clear(program);
  await userEvent.type(program, 'BS Psychology');
  await userEvent.click(screen.getByRole('button', { name: 'Save changes' }));
  await waitFor(() => expect(calls.find((c) => c.method === 'PATCH')?.body).toEqual({ program: 'BS Psychology' }));
  await waitFor(() => expect(where()).toBe('/students/st1'));
});

test('voiding an expanded visit reloads its edit history', async () => {
  const { calls } = setup({
    'GET /api/audit?entityType=visit&entityId=v1': [200, { entries: [] }],
    'POST /api/visits/v1/void': [200, { visit: { ...closedVisit, status: 'voided' } }],
  });
  renderApp('/students/st1');
  await userEvent.click(await screen.findByRole('button', { name: /Headache since morning/ }));
  await screen.findByText('Edit history');
  const audits = () => calls.filter((c) => c.url.startsWith('/api/audit')).length;
  expect(audits()).toBe(1);
  await userEvent.click(screen.getByRole('button', { name: 'Void' }));
  await userEvent.type(within(screen.getByRole('dialog')).getByLabelText('Reason'), 'Wrong student');
  await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Void visit' }));
  await waitFor(() => expect(audits()).toBe(2));
});
