import type TestAgent from 'supertest/lib/agent.js';
import { Medicine, StockBatch, StockMovement } from '../src/inventory/model.js';
import { Visit } from '../src/visits/model.js';
import { createStaff, createStudentWithAccount, loginAs } from './helpers.js';

type Agent = TestAgent;

async function setup() {
  const { user, password } = await createStaff();
  const agent = await loginAs(user, password);
  const { student, user: studentUser, password: studentPassword } = await createStudentWithAccount();
  return { agent, student, studentUser, studentPassword };
}

let medCount = 0;
async function medicine(agent: Agent, batches: [qty: number, expiry: string][], overrides: Record<string, unknown> = {}) {
  medCount++;
  const res = await agent.post('/api/medicines').send({ name: `Medicine ${medCount}`, strength: '500 mg', form: 'tablet', unit: 'tablet', lowStockThreshold: 1, ...overrides });
  const id = res.body.medicine._id as string;
  const ids: string[] = [];
  for (const [quantity, expiryDate] of batches) ids.push((await agent.post(`/api/medicines/${id}/restock`).send({ quantity, expiryDate })).body.batch._id);
  return { id, batches: ids };
}

const qty = async (batchId: string) => (await StockBatch.findById(batchId))!.quantity;
const visitBody = (studentId: unknown, medicines: { medicineId: string; quantity: number }[]) => ({
  studentId: String(studentId),
  complaintCategory: 'headache',
  complaintText: 'Headache since morning',
  medicines,
});

/** Every batch's quantity equals the sum of its movements, and never goes below zero. */
async function expectStockInvariant() {
  for (const b of await StockBatch.find()) {
    const moves = await StockMovement.find({ batch: b._id });
    expect(b.quantity).toBe(moves.reduce((s, m) => s + m.quantity, 0));
    expect(b.quantity).toBeGreaterThanOrEqual(0);
  }
}

test('creating a visit with 2 paracetamol deducts from the earliest-expiry batch and writes a dispense movement linked to the visit', async () => {
  const { agent, student } = await setup();
  const med = await medicine(agent, [
    [10, '2027-09-30'],
    [10, '2027-03-31'],
  ]);
  const res = await agent.post('/api/visits').send(visitBody(student._id, [{ medicineId: med.id, quantity: 2 }]));
  expect(res.status).toBe(201);
  expect(res.body.visit.medicines).toEqual([
    { medicine: expect.objectContaining({ _id: med.id, name: expect.any(String), strength: '500 mg', unit: 'tablet' }), quantity: 2, allocations: [{ batch: med.batches[1], quantity: 2 }] },
  ]);
  expect(await qty(med.batches[1])).toBe(8);
  expect(await qty(med.batches[0])).toBe(10);
  const move = await StockMovement.findOne({ type: 'dispense' });
  expect(move).toMatchObject({ quantity: -2 });
  expect(String(move!.visit)).toBe(res.body.visit._id);
  await expectStockInvariant();
});

test('dispense spanning two batches records two allocations', async () => {
  const { agent, student } = await setup();
  const med = await medicine(agent, [
    [3, '2027-03-31'],
    [10, '2027-09-30'],
  ]);
  const res = await agent.post('/api/visits').send(visitBody(student._id, [{ medicineId: med.id, quantity: 5 }]));
  expect(res.body.visit.medicines[0].allocations).toEqual([
    { batch: med.batches[0], quantity: 3 },
    { batch: med.batches[1], quantity: 2 },
  ]);
  await expectStockInvariant();
});

test('insufficient stock → 409 INSUFFICIENT_STOCK and no visit saved', async () => {
  const { agent, student } = await setup();
  const med = await medicine(agent, [[2, '2027-03-31']]);
  const res = await agent.post('/api/visits').send(visitBody(student._id, [{ medicineId: med.id, quantity: 3 }]));
  expect(res.status).toBe(409);
  expect(res.body.error.code).toBe('INSUFFICIENT_STOCK');
  expect(res.body.error.details).toMatchObject({ medicineId: med.id, requested: 3, onHand: 2, expired: 0 });
  expect(await Visit.countDocuments()).toBe(0);
  expect(await qty(med.batches[0])).toBe(2);
});

test('only expired stock → 409 with details.onHand 0 and details.expired > 0', async () => {
  const { agent, student } = await setup();
  const med = await medicine(agent, []);
  await StockBatch.create({ medicine: med.id, initialQuantity: 6, quantity: 6, expiryDate: new Date('2026-01-01T00:00:00+08:00'), receivedAt: new Date('2025-06-01') });
  const res = await agent.post('/api/visits').send(visitBody(student._id, [{ medicineId: med.id, quantity: 1 }]));
  expect(res.status).toBe(409);
  expect(res.body.error.details).toMatchObject({ onHand: 0, expired: 6 });
});

test('second medicine short → no visit, first medicine stock unchanged', async () => {
  const { agent, student } = await setup();
  const a = await medicine(agent, [[10, '2027-03-31']]);
  const b = await medicine(agent, [[1, '2027-03-31']]);
  const res = await agent.post('/api/visits').send(
    visitBody(student._id, [
      { medicineId: a.id, quantity: 2 },
      { medicineId: b.id, quantity: 2 },
    ]),
  );
  expect(res.status).toBe(409);
  expect(await Visit.countDocuments()).toBe(0);
  expect(await qty(a.batches[0])).toBe(10);
  expect(await StockMovement.countDocuments({ type: 'dispense' })).toBe(0);
});

test('the same medicine listed twice → 400', async () => {
  const { agent, student } = await setup();
  const a = await medicine(agent, [[10, '2027-03-31']]);
  const res = await agent.post('/api/visits').send(
    visitBody(student._id, [
      { medicineId: a.id, quantity: 1 },
      { medicineId: a.id, quantity: 1 },
    ]),
  );
  expect(res.status).toBe(400);
});

test('concurrent dispenses of the last unit: one 201, one 409, batch quantity 0', async () => {
  const { agent, student } = await setup();
  const other = await createStaff();
  const agent2 = await loginAs(other.user, other.password);
  const med = await medicine(agent, [[1, '2027-03-31']]);
  const body = visitBody(student._id, [{ medicineId: med.id, quantity: 1 }]);
  const results = await Promise.all([agent.post('/api/visits').send(body), agent2.post('/api/visits').send(body)]);
  expect(results.map((r) => r.status).sort()).toEqual([201, 409]);
  expect(await qty(med.batches[0])).toBe(0);
  expect(await Visit.countDocuments()).toBe(1);
  await expectStockInvariant();
});

test('PATCH 2 → 1 returns 1 unit to the later-expiring allocation; PATCH removing the medicine returns the rest', async () => {
  const { agent, student } = await setup();
  const med = await medicine(agent, [
    [1, '2027-03-31'],
    [10, '2027-09-30'],
  ]);
  const v = (await agent.post('/api/visits').send(visitBody(student._id, [{ medicineId: med.id, quantity: 2 }]))).body.visit;
  expect([await qty(med.batches[0]), await qty(med.batches[1])]).toEqual([0, 9]);

  const down = await agent.patch(`/api/visits/${v._id}`).send({ medicines: [{ medicineId: med.id, quantity: 1 }] });
  expect(down.status).toBe(200);
  expect(down.body.visit.medicines[0]).toMatchObject({ quantity: 1, allocations: [{ batch: med.batches[0], quantity: 1 }] });
  expect([await qty(med.batches[0]), await qty(med.batches[1])]).toEqual([0, 10]);
  await expectStockInvariant();

  const up = await agent.patch(`/api/visits/${v._id}`).send({ medicines: [{ medicineId: med.id, quantity: 3 }] });
  expect(up.body.visit.medicines[0].quantity).toBe(3);
  expect([await qty(med.batches[0]), await qty(med.batches[1])]).toEqual([0, 8]);

  const removed = await agent.patch(`/api/visits/${v._id}`).send({ medicines: [] });
  expect(removed.body.visit.medicines).toEqual([]);
  expect([await qty(med.batches[0]), await qty(med.batches[1])]).toEqual([1, 10]);
  expect(await StockMovement.countDocuments({ type: 'return' })).toBe(3);
  await expectStockInvariant();
});

test('PATCH without a medicines field leaves stock alone', async () => {
  const { agent, student } = await setup();
  const med = await medicine(agent, [[10, '2027-03-31']]);
  const v = (await agent.post('/api/visits').send(visitBody(student._id, [{ medicineId: med.id, quantity: 2 }]))).body.visit;
  expect((await agent.patch(`/api/visits/${v._id}`).send({ assessment: 'Tension headache' })).status).toBe(200);
  expect(await qty(med.batches[0])).toBe(8);
  expect(await StockMovement.countDocuments({ type: { $in: ['dispense', 'return'] } })).toBe(1);
});

test('inactive medicine cannot be dispensed (409) but existing visits still show it', async () => {
  const { agent, student } = await setup();
  const med = await medicine(agent, [[10, '2027-03-31']]);
  const v = (await agent.post('/api/visits').send(visitBody(student._id, [{ medicineId: med.id, quantity: 1 }]))).body.visit;
  await agent.patch(`/api/medicines/${med.id}`).send({ active: false });
  const res = await agent.post('/api/visits').send(visitBody(student._id, [{ medicineId: med.id, quantity: 1 }]));
  expect(res.status).toBe(409);
  expect(res.body.error.code).toBe('MEDICINE_INACTIVE');
  const again = await agent.get(`/api/visits/${v._id}`);
  expect(again.body.visit.medicines[0].medicine.name).toBe((await Medicine.findById(med.id))!.name);
  // Editing other fields of that visit still works: its medicine isn't re-dispensed.
  expect((await agent.patch(`/api/visits/${v._id}`).send({ medicines: [{ medicineId: med.id, quantity: 1 }], assessment: 'x' })).status).toBe(200);
});

test('void without medicineGiven on a visit with medicines → 400; medicineGiven false returns stock; true keeps it deducted', async () => {
  const { agent, student } = await setup();
  const med = await medicine(agent, [[10, '2027-03-31']]);
  const a = (await agent.post('/api/visits').send(visitBody(student._id, [{ medicineId: med.id, quantity: 2 }]))).body.visit;
  const b = (await agent.post('/api/visits').send(visitBody(student._id, [{ medicineId: med.id, quantity: 3 }]))).body.visit;
  expect(await qty(med.batches[0])).toBe(5);

  const missing = await agent.post(`/api/visits/${a._id}/void`).send({ reason: 'Wrong student' });
  expect(missing.status).toBe(400);
  expect(missing.body.error.code).toBe('MEDICINE_GIVEN_REQUIRED');

  expect((await agent.post(`/api/visits/${a._id}/void`).send({ reason: 'Wrong student', medicineGiven: false })).status).toBe(200);
  expect(await qty(med.batches[0])).toBe(7);
  expect((await agent.post(`/api/visits/${b._id}/void`).send({ reason: 'Duplicate entry', medicineGiven: true })).status).toBe(200);
  expect(await qty(med.batches[0])).toBe(7);
  await expectStockInvariant();

  // A visit without medicines voids as before.
  const c = (await agent.post('/api/visits').send(visitBody(student._id, []))).body.visit;
  expect((await agent.post(`/api/visits/${c._id}/void`).send({ reason: 'Test entry' })).status).toBe(200);
});

test('concurrent void and medicine edit leave stock consistent', async () => {
  const { agent, student } = await setup();
  const med = await medicine(agent, [[10, '2027-03-31']]);
  const v = (await agent.post('/api/visits').send(visitBody(student._id, [{ medicineId: med.id, quantity: 2 }]))).body.visit;
  await Promise.all([
    agent.post(`/api/visits/${v._id}/void`).send({ reason: 'Wrong student', medicineGiven: false }),
    agent.patch(`/api/visits/${v._id}`).send({ medicines: [{ medicineId: med.id, quantity: 4 }] }),
  ]);
  const final = (await Visit.findById(v._id))!;
  const dispensed = final.status === 'voided' ? 0 : final.medicines.reduce((s, m) => s + m.quantity, 0);
  expect(await qty(med.batches[0])).toBe(10 - dispensed);
  await expectStockInvariant();
});

test("student's /api/me/visits shows medicine names without allocations", async () => {
  const { agent, student, studentUser, studentPassword } = await setup();
  const med = await medicine(agent, [[10, '2027-03-31']], { name: 'Paracetamol' });
  await agent.post('/api/visits').send(visitBody(student._id, [{ medicineId: med.id, quantity: 2 }]));
  const me = await loginAs(studentUser, studentPassword);
  const res = await me.get('/api/me/visits');
  expect(res.body.visits[0].medicines).toEqual([{ medicine: expect.objectContaining({ name: 'Paracetamol', strength: '500 mg' }), quantity: 2 }]);
});

test("medicine detail links each dispense movement to the visit's student", async () => {
  const { agent, student } = await setup();
  const med = await medicine(agent, [[10, '2027-09-30']]);
  const visit = (await agent.post('/api/visits').send(visitBody(student._id, [{ medicineId: med.id, quantity: 2 }]))).body.visit;
  const res = await agent.get(`/api/medicines/${med.id}`);
  const dispense = res.body.movements.find((m: { type: string }) => m.type === 'dispense');
  expect(dispense.visit).toEqual({ _id: visit._id, student: String(student._id) });
});

test('the visit audit records medicine changes by name, readable in the edit history', async () => {
  const { agent, student } = await setup();
  const med = await medicine(agent, [[10, '2027-09-30']], { name: 'Paracetamol' });
  const visit = (await agent.post('/api/visits').send(visitBody(student._id, [{ medicineId: med.id, quantity: 2 }]))).body.visit;
  await agent.patch(`/api/visits/${visit._id}`).send({ medicines: [{ medicineId: med.id, quantity: 1 }] });
  const audit = (await agent.get(`/api/audit?entityType=visit&entityId=${visit._id}`)).body.entries;
  const update = audit.find((e: { action: string }) => e.action === 'update');
  expect(update.changes.medicines).toEqual({ from: ['Paracetamol 500 mg × 2'], to: ['Paracetamol 500 mg × 1'] });
  const create = audit.find((e: { action: string }) => e.action === 'create');
  expect(create.changes.medicines).toEqual({ from: null, to: ['Paracetamol 500 mg × 2'] });
});
