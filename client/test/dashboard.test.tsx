import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { mockApi, renderApp, staffUser, type Routes } from './util';

const zeros = () => Array(12).fill(0);
function dashboard(over: Record<string, unknown> = {}) {
  return {
    range: 'today',
    kpis: { visits: 18, visitsPrev: 14, sentHome: 2, referred: 1, avgMinutes: 24 },
    openVisits: [
      {
        _id: 'v1',
        timeIn: '2026-12-07T02:42:00Z',
        complaintCategory: 'dysmenorrhea',
        student: { _id: 'st1', studentNumber: '2023-00777', firstName: 'Maria', lastName: 'Santos', program: 'BS Nursing', yearLevel: 3, allergies: ['Mefenamic acid'] },
      },
    ],
    topComplaint: { category: 'headache', count: 34 },
    monthly: { year: 2026, visits: zeros(), lastYear: zeros(), sentHome: zeros() },
    heatmap: { counts: [0, 1, 2, 3, 4].map(() => [0, 0, 0, 0, 0]) },
    topComplaints: [{ category: 'headache', count: 34 }],
    ...over,
  };
}

function setup(data = dashboard(), extra: Routes = {}) {
  return mockApi({
    'GET /api/auth/me': [200, { user: staffUser }],
    'GET /api/visits?status=open': [200, { visits: [], total: 1 }],
    'GET /api/dashboard': [200, data],
    ...extra,
  });
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-07T03:00:00Z')); // Monday 11:00 in Manila
});
afterEach(() => vi.useRealTimers());

test('renders KPI numbers and the vs-last-Monday chip for today', async () => {
  setup();
  renderApp('/');
  const card = (await screen.findByText('Visits today')).closest('section > div') as HTMLElement;
  expect(within(card).getByText('18')).toBeInTheDocument();
  expect(card).toHaveTextContent('Up 4');
  expect(within(card).getByText('vs last Monday')).toBeInTheDocument();
  const cardOf = (title: string) => screen.getByText(title).closest('section > div') as HTMLElement;
  await waitFor(() => expect(cardOf('Sent home · Referred')).toHaveTextContent(/Referred2 · 1/));
  await waitFor(() => expect(cardOf('Avg time in clinic')).toHaveTextContent(/clinic24 min/));
});

test('switching to This month refetches with range=month', async () => {
  const { calls } = setup();
  renderApp('/');
  await screen.findByText('Visits today');
  await userEvent.click(screen.getByRole('button', { name: 'This month' }));
  await waitFor(() => expect(calls.some((c) => c.url === '/api/dashboard?range=month')).toBe(true));
});

test('open visit with allergies shows the allergy chip', async () => {
  setup();
  renderApp('/');
  expect(await screen.findByText('Maria Santos')).toBeInTheDocument();
  expect(screen.getByText('Allergy: Mefenamic acid')).toBeInTheDocument();
});

test('Close visit with Referred requires a referral note before submitting', async () => {
  const { calls } = setup(dashboard(), { 'POST /api/visits/v1/close': [200, { visit: { _id: 'v1' } }] });
  renderApp('/');
  await userEvent.click(await screen.findByRole('button', { name: 'Close visit' }));
  const dialog = screen.getByRole('dialog');
  await userEvent.click(within(dialog).getByRole('button', { name: 'Referred' }));
  await userEvent.click(within(dialog).getByRole('button', { name: 'Close visit' }));
  expect(within(dialog).getByText('Add a referral note')).toBeInTheDocument();
  expect(calls.some((c) => c.method === 'POST')).toBe(false);
  await userEvent.type(within(dialog).getByLabelText('Referral note'), 'To Davao Doctors ER');
  await userEvent.click(within(dialog).getByRole('button', { name: 'Close visit' }));
  await waitFor(() =>
    expect(calls.find((c) => c.method === 'POST')?.body).toEqual({ outcome: 'referred', referralNote: 'To Davao Doctors ER' }),
  );
});

test('empty openVisits shows the empty message', async () => {
  setup(dashboard({ openVisits: [] }));
  renderApp('/');
  expect(await screen.findByText('No one is in the clinic right now.')).toBeInTheDocument();
});

test('avgMinutes null renders —', async () => {
  setup(dashboard({ kpis: { visits: 0, visitsPrev: 0, sentHome: 0, referred: 0, avgMinutes: null } }));
  renderApp('/');
  const label = await screen.findByText('Avg time in clinic');
  expect(within(label.parentElement!).getByText('—')).toBeInTheDocument();
});
