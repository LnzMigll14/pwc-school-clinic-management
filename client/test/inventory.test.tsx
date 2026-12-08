import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { mockApi, renderApp, staffUser, studentUser, where, type Routes } from './util';

const summary = { expiredQuantity: 0, nearestExpiry: '2027-02-28T16:00:00.000Z', lowStock: false, expiringSoon: false, hasExpired: false };
const para = { _id: 'm1', name: 'Paracetamol', strength: '500 mg', form: 'tablet', unit: 'tablet', lowStockThreshold: 40, active: true, ...summary, onHand: 42 };
const mef = { _id: 'm2', name: 'Mefenamic acid', strength: '500 mg', form: 'capsule', unit: 'capsule', lowStockThreshold: 30, active: true, ...summary, onHand: 18, lowStock: true };
const peroxide = { _id: 'm3', name: 'Hydrogen peroxide', strength: '3%', form: 'solution', unit: 'bottle', lowStockThreshold: 2, active: true, ...summary, onHand: 10, expiredQuantity: 6, hasExpired: true };
const medicines = [mef, para, peroxide];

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
  conditions: [],
};
const paraRef = { _id: 'm1', name: 'Paracetamol', strength: '500 mg', form: 'tablet', unit: 'tablet' };
const visitWithMedicine = {
  _id: 'v1',
  student: { _id: 'st1', studentNumber: '2023-00777', firstName: 'Maria', lastName: 'Santos' },
  handledBy: { _id: 'n1', name: 'Ana Santos', title: 'Nurse' },
  timeIn: '2026-12-02T01:12:00Z',
  timeOut: '2026-12-02T01:40:00Z',
  complaintCategory: 'headache',
  complaintText: 'Headache since morning',
  outcome: 'back_to_class',
  status: 'closed',
  medicines: [{ medicine: paraRef, quantity: 2, allocations: [{ batch: 'b1', quantity: 2 }] }],
};

function setup(extra: Routes = {}) {
  return mockApi({
    'GET /api/auth/me': [200, { user: staffUser }],
    'GET /api/visits?status=open': [200, { visits: [], total: 0 }],
    'GET /api/medicines': [200, { medicines }],
    'GET /api/students/st1': [200, { student: maria, account: { active: true } }],
    'GET /api/students/st1/visits': [200, { visits: [], counts: { total: 0, thisMonth: 0 } }],
    ...extra,
  });
}

async function fillRequired() {
  await userEvent.click(await screen.findByRole('button', { name: 'Headache' }));
  await userEvent.type(screen.getByLabelText(/Describe it/), 'Headache since morning');
}
const save = () => screen.getByRole('button', { name: /^Save/ });

async function addMedicine(id: string, quantity?: string) {
  await userEvent.click(screen.getByRole('button', { name: 'Add medicine' }));
  const selects = await screen.findAllByLabelText('Medicine');
  const select = selects[selects.length - 1];
  await waitFor(() => expect(within(select).getAllByRole('option').length).toBeGreaterThan(1));
  await userEvent.selectOptions(select, id);
  if (quantity) {
    const qty = screen.getAllByLabelText('Quantity').at(-1)!;
    await userEvent.clear(qty);
    await userEvent.type(qty, quantity);
  }
}

test('medicine given: picking a medicine shows its stock and sends it with the visit', async () => {
  const { calls } = setup({ 'POST /api/visits': [201, { visit: { ...visitWithMedicine, _id: 'v9' } }] });
  renderApp('/visits/new?student=st1');
  await fillRequired();
  await addMedicine('m1', '2');
  expect(screen.getByText(/42 tablets on hand/)).toBeInTheDocument();
  await userEvent.click(save());
  await waitFor(() => expect(where()).toBe('/students/st1?open=v9'));
  expect(calls.find((c) => c.method === 'POST')!.body.medicines).toEqual([{ medicineId: 'm1', quantity: 2 }]);
});

test('picking a medicine the student is allergic to shows a warning', async () => {
  setup();
  renderApp('/visits/new?student=st1');
  await fillRequired();
  await addMedicine('m2');
  expect(screen.getByRole('alert')).toHaveTextContent('Maria is allergic to Mefenamic acid');
});

test('quantity above what is on hand blocks save', async () => {
  const { calls } = setup();
  renderApp('/visits/new?student=st1');
  await fillRequired();
  await addMedicine('m1', '50');
  await userEvent.click(save());
  expect(screen.getByLabelText('Quantity')).toHaveAccessibleDescription('Only 42 on hand');
  expect(calls.some((c) => c.method === 'POST')).toBe(false);
});

test('a medicine row left empty blocks save', async () => {
  const { calls } = setup();
  renderApp('/visits/new?student=st1');
  await fillRequired();
  await userEvent.click(screen.getByRole('button', { name: 'Add medicine' }));
  await userEvent.click(save());
  expect(screen.getByLabelText('Medicine')).toHaveAccessibleDescription('Choose a medicine or remove this row');
  expect(calls.some((c) => c.method === 'POST')).toBe(false);
});

test('editing a visit: changing the quantity sends only medicines, and stock counts its own units', async () => {
  const { calls } = setup({
    'GET /api/visits/v1': [200, { visit: visitWithMedicine }],
    'PATCH /api/visits/v1': (body) => [200, { visit: { ...visitWithMedicine, ...body } }],
  });
  renderApp('/visits/v1/edit');
  const qty = await screen.findByLabelText('Quantity');
  expect(qty).toHaveValue(2);
  await userEvent.clear(qty);
  await userEvent.type(qty, '44'); // 42 on hand + the 2 this visit already took
  await userEvent.click(save());
  await waitFor(() => expect(calls.find((c) => c.method === 'PATCH')?.body).toEqual({ medicines: [{ medicineId: 'm1', quantity: 44 }] }));
});

test('voiding a visit with medicine asks whether it was given', async () => {
  const { calls } = setup({
    'GET /api/students/st1/visits': [200, { visits: [{ ...visitWithMedicine, student: 'st1' }], counts: { total: 1, thisMonth: 1 } }],
    'POST /api/visits/v1/void': [200, { visit: { ...visitWithMedicine, status: 'voided' } }],
  });
  renderApp('/students/st1');
  await userEvent.click(await screen.findByRole('button', { name: 'Void' }));
  const dialog = screen.getByRole('dialog');
  await userEvent.type(within(dialog).getByLabelText('Reason'), 'Wrong student');
  await userEvent.click(within(dialog).getByRole('button', { name: 'Void visit' }));
  expect(within(dialog).getByText('Say whether the medicine was given')).toBeInTheDocument();
  expect(calls.some((c) => c.method === 'POST')).toBe(false);
  await userEvent.click(within(dialog).getByRole('button', { name: 'No, return it to stock' }));
  await userEvent.click(within(dialog).getByRole('button', { name: 'Void visit' }));
  await waitFor(() => expect(calls.find((c) => c.method === 'POST')?.body).toEqual({ reason: 'Wrong student', medicineGiven: false }));
});

test('expanded visit on the profile lists the medicine given', async () => {
  setup({ 'GET /api/students/st1/visits': [200, { visits: [{ ...visitWithMedicine, student: 'st1' }], counts: { total: 1, thisMonth: 1 } }], 'GET /api/audit': [200, { entries: [] }] });
  renderApp('/students/st1?open=v1');
  expect(await screen.findByText('Paracetamol 500 mg × 2')).toBeInTheDocument();
});

test('inventory lists medicines with flags and filters by alert', async () => {
  setup();
  renderApp('/inventory');
  const rows = await screen.findAllByRole('listitem');
  expect(rows).toHaveLength(3);
  expect(within(rows[0]).getByText('Mefenamic acid')).toBeInTheDocument();
  expect(within(rows[0]).getByText('Low stock')).toBeInTheDocument();
  expect(within(rows[0]).getByText('18 capsules')).toBeInTheDocument();
  expect(within(rows[2]).getByText('Expired stock')).toBeInTheDocument();
  await userEvent.click(screen.getByRole('button', { name: /^Low stock/ }));
  expect(screen.getAllByRole('listitem')).toHaveLength(1);
  await userEvent.click(within(screen.getAllByRole('listitem')[0]).getByRole('link', { name: /Mefenamic acid/ }));
  expect(where()).toBe('/inventory/m2');
});

test('add medicine posts the form', async () => {
  const { calls } = setup({ 'POST /api/medicines': (body) => [201, { medicine: { _id: 'm9', active: true, ...body } }] });
  renderApp('/inventory');
  await userEvent.click(await screen.findByRole('button', { name: 'Add medicine' }));
  const dialog = screen.getByRole('dialog');
  await userEvent.type(within(dialog).getByLabelText('Name'), 'Cetirizine');
  await userEvent.type(within(dialog).getByLabelText('Strength'), '10 mg');
  await userEvent.selectOptions(within(dialog).getByLabelText('Form'), 'tablet');
  await userEvent.type(within(dialog).getByLabelText('Unit'), 'tablet');
  await userEvent.type(within(dialog).getByLabelText(/Low-stock alert at/), '15');
  await userEvent.click(within(dialog).getByRole('button', { name: 'Add medicine' }));
  await waitFor(() =>
    expect(calls.find((c) => c.method === 'POST')?.body).toEqual({ name: 'Cetirizine', strength: '10 mg', form: 'tablet', unit: 'tablet', lowStockThreshold: 15 }),
  );
});

const detail = {
  medicine: peroxide,
  summary: { onHand: 10, expiredQuantity: 6, nearestExpiry: '2028-11-07T16:00:00.000Z', lowStock: false, expiringSoon: false, hasExpired: true },
  batches: [
    { _id: 'b1', medicine: 'm3', initialQuantity: 6, quantity: 6, expiryDate: '2026-11-27T16:00:00.000Z', receivedAt: '2025-11-02T00:00:00.000Z', expired: true },
    { _id: 'b2', medicine: 'm3', batchNo: 'HP-22', initialQuantity: 10, quantity: 10, expiryDate: '2028-11-07T16:00:00.000Z', receivedAt: '2026-10-08T00:00:00.000Z', expired: false },
  ],
  movements: [
    { _id: 'mv2', medicine: 'm3', batch: 'b2', type: 'restock', quantity: 10, actor: { _id: 'n1', name: 'Teresita Cruz', title: 'Head Nurse' }, at: '2026-10-08T00:00:00.000Z' },
    { _id: 'mv1', medicine: 'm3', batch: 'b1', type: 'dispense', quantity: -1, visit: { _id: 'v1', student: 'st1' }, actor: { _id: 'n2', name: 'Ana Santos', title: 'Nurse' }, at: '2026-01-08T00:00:00.000Z' },
  ],
};

test('medicine page shows batches, flags expired ones, and restocks', async () => {
  const { calls } = setup({ 'GET /api/medicines/m3': [200, detail], 'POST /api/medicines/m3/restock': [201, { batch: {} }] });
  renderApp('/inventory/m3');
  expect(await screen.findByRole('heading', { name: 'Hydrogen peroxide 3%' })).toBeInTheDocument();
  const batches = within(screen.getByRole('region', { name: 'Batches' })).getAllByRole('listitem');
  expect(within(batches[0]).getByText('Expired')).toBeInTheDocument();
  expect(within(batches[1]).getByText(/HP-22/)).toBeInTheDocument();
  expect(screen.getByRole('link', { name: /Given on a visit/ })).toHaveAttribute('href', '/students/st1?open=v1');

  await userEvent.click(screen.getByRole('button', { name: 'Restock' }));
  const dialog = screen.getByRole('dialog');
  await userEvent.type(within(dialog).getByLabelText('Quantity'), '24');
  await userEvent.type(within(dialog).getByLabelText('Expiry date'), '2028-06-30');
  await userEvent.type(within(dialog).getByLabelText(/Batch no/), 'HP-30');
  await userEvent.click(within(dialog).getByRole('button', { name: 'Add stock' }));
  await waitFor(() => expect(calls.find((c) => c.method === 'POST')?.body).toEqual({ quantity: 24, expiryDate: '2028-06-30', batchNo: 'HP-30' }));
});

test('removing stock from a batch asks for a reason', async () => {
  const { calls } = setup({ 'GET /api/medicines/m3': [200, detail], 'POST /api/medicines/m3/adjust': [200, { batch: {} }] });
  renderApp('/inventory/m3');
  const batches = within(await screen.findByRole('region', { name: 'Batches' })).getAllByRole('listitem');
  await userEvent.click(within(batches[0]).getByRole('button', { name: 'Remove stock' }));
  const dialog = screen.getByRole('dialog');
  expect(within(dialog).getByLabelText('Quantity')).toHaveValue(6);
  await userEvent.click(within(dialog).getByRole('button', { name: 'Remove' }));
  expect(within(dialog).getByText('Give a reason (at least 3 characters)')).toBeInTheDocument();
  await userEvent.type(within(dialog).getByLabelText('Reason'), 'Disposed: expired');
  await userEvent.click(within(dialog).getByRole('button', { name: 'Remove' }));
  await waitFor(() => expect(calls.find((c) => c.method === 'POST')?.body).toEqual({ batchId: 'b1', quantity: -6, reason: 'Disposed: expired' }));
});

test('dashboard shows medicine alerts linking to inventory', async () => {
  const s = (over: object) => ({ ...summary, onHand: 1, ...over });
  setup({
    'GET /api/dashboard': [
      200,
      {
        range: 'today',
        kpis: { visits: 1, visitsPrev: 1, sentHome: 0, referred: 0, avgMinutes: null },
        openVisits: [],
        topComplaint: null,
        monthly: { year: 2026, visits: Array(12).fill(0), lastYear: Array(12).fill(0), sentHome: Array(12).fill(0) },
        heatmap: { counts: [0, 1, 2, 3, 4].map(() => [0, 0, 0, 0, 0]) },
        topComplaints: [],
      },
    ],
    'GET /api/inventory/alerts': [
      200,
      {
        lowStock: [
          { medicine: mef, summary: s({ lowStock: true }) },
          { medicine: para, summary: s({ lowStock: true }) },
        ],
        expiringSoon: [{ medicine: para, summary: s({ expiringSoon: true }) }],
        expired: [{ medicine: peroxide, summary: s({ hasExpired: true }) }],
      },
    ],
  });
  renderApp('/');
  const card = (await screen.findByText('Medicine alerts')).closest('section > *') as HTMLElement;
  expect(await within(card).findByText('3')).toBeInTheDocument(); // three different medicines
  expect(within(card).getByText('2 low · 1 expiring · 1 expired')).toBeInTheDocument();
  expect(within(card).getByRole('link', { name: 'See inventory' })).toHaveAttribute('href', '/inventory');
});

test('a student sees the medicine given on their visits', async () => {
  mockApi({
    'GET /api/auth/me': [200, { user: studentUser }],
    'GET /api/me/profile': [200, { student: maria }],
    'GET /api/me/visits': [200, { visits: [{ ...visitWithMedicine, student: 'st1', medicines: [{ medicine: paraRef, quantity: 2 }] }], counts: { total: 1, thisMonth: 1 } }],
  });
  renderApp('/me');
  expect(await screen.findByText('Paracetamol 500 mg × 2')).toBeInTheDocument();
});

test('Inventory is in the main navigation', async () => {
  setup({ 'GET /api/dashboard': [500, {}] });
  renderApp('/');
  await userEvent.click(await screen.findByRole('link', { name: 'Inventory' }));
  expect(where()).toBe('/inventory');
});
