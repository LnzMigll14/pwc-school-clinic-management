import { fireEvent, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { mockApi, renderApp, staffUser } from './util';

const visit = (i: number) => ({
  _id: `v${i}`,
  student: { _id: 'st1', studentNumber: '2023-00777', firstName: 'Maria', lastName: 'Santos' },
  handledBy: { _id: 'n1', name: 'Ana Santos', title: 'Nurse' },
  timeIn: '2026-12-07T02:55:00Z',
  complaintCategory: 'headache',
  complaintText: 'Headache',
  status: 'open',
});

function setup(total = 3) {
  const { calls } = mockApi({
    'GET /api/auth/me': [200, { user: staffUser }],
    'GET /api/visits': (_b, url) => {
      const page = Number(new URLSearchParams(url.split('?')[1]).get('page') ?? 1);
      const n = Math.max(0, Math.min(50, total - (page - 1) * 50));
      return [200, { visits: Array.from({ length: n }, (_, i) => visit((page - 1) * 50 + i)), total }];
    },
  });
  const listCalls = () => calls.filter((c) => c.url.startsWith('/api/visits?') && c.url.includes('page=')).map((c) => decodeURIComponent(c.url));
  return { listCalls };
}

test('Open tab requests status=open', async () => {
  const { listCalls } = setup();
  renderApp('/visits');
  await screen.findAllByText('Maria Santos');
  expect(listCalls()).toEqual(['/api/visits?status=open&page=1']);
  await userEvent.click(screen.getByRole('button', { name: 'All' }));
  await waitFor(() => expect(listCalls()).toContain('/api/visits?page=1'));
  await userEvent.click(screen.getByRole('button', { name: 'Voided' }));
  await waitFor(() => expect(listCalls()).toContain('/api/visits?status=voided&page=1'));
});

test('date range sends Manila start/end of day as UTC ISO', async () => {
  const { listCalls } = setup();
  renderApp('/visits');
  await screen.findAllByText('Maria Santos');
  fireEvent.change(screen.getByLabelText('From'), { target: { value: '2026-12-07' } });
  fireEvent.change(screen.getByLabelText('To'), { target: { value: '2026-12-07' } });
  await waitFor(() =>
    expect(listCalls()).toContain('/api/visits?status=open&from=2026-12-06T16:00:00.000Z&to=2026-12-07T15:59:59.999Z&page=1'),
  );
});

test('pagination requests page 2', async () => {
  const { listCalls } = setup(120);
  renderApp('/visits');
  expect(await screen.findByText('Showing 1–50 of 120')).toBeInTheDocument();
  await userEvent.click(screen.getByRole('button', { name: 'Next page' }));
  expect(await screen.findByText('Showing 51–100 of 120')).toBeInTheDocument();
  expect(listCalls()).toContain('/api/visits?status=open&page=2');
});
