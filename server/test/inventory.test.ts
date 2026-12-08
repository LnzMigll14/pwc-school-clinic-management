import { AuditLog } from '../src/audit/model.js';
import { Medicine, StockBatch, StockMovement } from '../src/inventory/model.js';
import { createStaff, createStudentWithAccount, loginAs } from './helpers.js';

const NOW = new Date('2026-12-07T02:00:00Z'); // Mon 10:00 Manila

async function staffAgent() {
  const { user, password } = await createStaff();
  return { me: user, agent: await loginAs(user, password) };
}

const paracetamol = { name: 'Paracetamol', strength: '500 mg', form: 'tablet', unit: 'tablet', lowStockThreshold: 20 };

async function createMedicine(agent: Awaited<ReturnType<typeof staffAgent>>['agent'], overrides: Record<string, unknown> = {}) {
  const res = await agent.post('/api/medicines').send({ ...paracetamol, ...overrides });
  expect(res.status).toBe(201);
  return res.body.medicine as { _id: string };
}

afterEach(() => {
  vi.useRealTimers();
});

test('create medicine and list it with onHand 0 and lowStock true', async () => {
  const { agent } = await staffAgent();
  const med = await createMedicine(agent);
  const list = await agent.get('/api/medicines');
  expect(list.status).toBe(200);
  expect(list.body.medicines).toHaveLength(1);
  expect(list.body.medicines[0]).toMatchObject({ _id: med._id, name: 'Paracetamol', onHand: 0, lowStock: true, active: true });
  expect(await AuditLog.countDocuments({ entityType: 'medicine', entityId: med._id, action: 'create' })).toBe(1);
});

test('duplicate name+strength+form (different case) → 409', async () => {
  const { agent } = await staffAgent();
  await createMedicine(agent);
  const res = await agent.post('/api/medicines').send({ ...paracetamol, name: 'PARACETAMOL' });
  expect(res.status).toBe(409);
});

test('restock adds a batch and a restock movement; onHand increases', async () => {
  const { agent, me } = await staffAgent();
  const med = await createMedicine(agent);
  const res = await agent.post(`/api/medicines/${med._id}/restock`).send({ quantity: 100, expiryDate: '2027-06-30', batchNo: 'B-1' });
  expect(res.status).toBe(201);
  expect(res.body.batch).toMatchObject({ quantity: 100, initialQuantity: 100, batchNo: 'B-1' });
  expect(new Date(res.body.batch.expiryDate).toISOString()).toBe('2027-06-29T16:00:00.000Z'); // Manila start of day
  const movements = await StockMovement.find({ medicine: med._id });
  expect(movements).toHaveLength(1);
  expect(movements[0]).toMatchObject({ type: 'restock', quantity: 100 });
  expect(String(movements[0].actor)).toBe(String(me._id));
  const detail = await agent.get(`/api/medicines/${med._id}`);
  expect(detail.body.summary).toMatchObject({ onHand: 100, lowStock: false });
});

test('restock rejects quantity 0, -5, 2.5 and an expiry before today with 400, writing nothing', async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(NOW);
  const { agent } = await staffAgent();
  const med = await createMedicine(agent);
  for (const body of [
    { quantity: 0, expiryDate: '2027-06-30' },
    { quantity: -5, expiryDate: '2027-06-30' },
    { quantity: 2.5, expiryDate: '2027-06-30' },
    { quantity: 10, expiryDate: '2026-12-06' },
    { quantity: 10, expiryDate: '30/06/2027' },
  ]) {
    expect((await agent.post(`/api/medicines/${med._id}/restock`).send(body)).status).toBe(400);
  }
  expect((await agent.post(`/api/medicines/${med._id}/restock`).send({ quantity: 10, expiryDate: '2026-12-07' })).status).toBe(201); // today is fine
  expect(await StockBatch.countDocuments()).toBe(1);
  expect(await StockMovement.countDocuments()).toBe(1);
});

test('adjust -3 with reason disposes stock; adjust below zero → 409; missing reason → 400', async () => {
  const { agent } = await staffAgent();
  const med = await createMedicine(agent);
  const batch = (await agent.post(`/api/medicines/${med._id}/restock`).send({ quantity: 5, expiryDate: '2027-06-30' })).body.batch;
  const ok = await agent.post(`/api/medicines/${med._id}/adjust`).send({ batchId: batch._id, quantity: -3, reason: 'Damaged packs' });
  expect(ok.status).toBe(200);
  expect(ok.body.batch.quantity).toBe(2);
  expect(await StockMovement.findOne({ type: 'adjustment' })).toMatchObject({ quantity: -3, reason: 'Damaged packs' });
  const tooMuch = await agent.post(`/api/medicines/${med._id}/adjust`).send({ batchId: batch._id, quantity: -3, reason: 'Disposal' });
  expect(tooMuch.status).toBe(409);
  expect(tooMuch.body.error.code).toBe('INSUFFICIENT_STOCK');
  expect((await agent.post(`/api/medicines/${med._id}/adjust`).send({ batchId: batch._id, quantity: -1 })).status).toBe(400);
  expect((await agent.post(`/api/medicines/${med._id}/adjust`).send({ batchId: batch._id, quantity: 0, reason: 'Nothing' })).status).toBe(400);
  expect((await StockBatch.findById(batch._id))!.quantity).toBe(2);
  expect(await StockMovement.countDocuments({ type: 'adjustment' })).toBe(1);
});

test('adjusting a batch of another medicine → 404', async () => {
  const { agent } = await staffAgent();
  const a = await createMedicine(agent);
  const b = await createMedicine(agent, { name: 'Ibuprofen', strength: '400 mg' });
  const batch = (await agent.post(`/api/medicines/${a._id}/restock`).send({ quantity: 5, expiryDate: '2027-06-30' })).body.batch;
  expect((await agent.post(`/api/medicines/${b._id}/adjust`).send({ batchId: batch._id, quantity: -1, reason: 'Wrong one' })).status).toBe(404);
});

test('expired batch excluded from onHand but shown with expired: true in detail', async () => {
  const { agent, me } = await staffAgent();
  const med = await createMedicine(agent);
  await StockBatch.create({ medicine: med._id, initialQuantity: 7, quantity: 7, expiryDate: new Date('2026-01-01T00:00:00+08:00'), receivedAt: new Date('2025-06-01') });
  await StockMovement.create({ medicine: med._id, type: 'restock', quantity: 7, actor: me._id });
  await agent.post(`/api/medicines/${med._id}/restock`).send({ quantity: 30, expiryDate: '2099-01-31' });
  const detail = await agent.get(`/api/medicines/${med._id}`);
  expect(detail.body.summary).toMatchObject({ onHand: 30, expiredQuantity: 7, hasExpired: true });
  expect(detail.body.batches.map((b: { quantity: number; expired: boolean }) => [b.quantity, b.expired])).toEqual([
    [7, true],
    [30, false],
  ]);
  expect(detail.body.movements).toHaveLength(2);
  expect(detail.body.movements[0].actor).toMatchObject({ name: me.name });
});

test('alerts lists low-stock, expiring-soon and expired medicines', async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(NOW);
  const { agent } = await staffAgent();
  const low = await createMedicine(agent, { name: 'Low', lowStockThreshold: 10 });
  const soon = await createMedicine(agent, { name: 'Soon', lowStockThreshold: 1 });
  const old = await createMedicine(agent, { name: 'Old', lowStockThreshold: 1 });
  const fine = await createMedicine(agent, { name: 'Fine', lowStockThreshold: 1 });
  const inactive = await createMedicine(agent, { name: 'Gone', lowStockThreshold: 10 });
  await agent.patch(`/api/medicines/${inactive._id}`).send({ active: false });
  await agent.post(`/api/medicines/${low._id}/restock`).send({ quantity: 5, expiryDate: '2027-12-31' });
  await agent.post(`/api/medicines/${soon._id}/restock`).send({ quantity: 50, expiryDate: '2027-01-06' });
  await agent.post(`/api/medicines/${old._id}/restock`).send({ quantity: 50, expiryDate: '2027-12-31' });
  await StockBatch.create({ medicine: old._id, initialQuantity: 4, quantity: 4, expiryDate: new Date('2026-11-30T00:00:00+08:00'), receivedAt: new Date('2026-01-01') });
  await agent.post(`/api/medicines/${fine._id}/restock`).send({ quantity: 50, expiryDate: '2027-12-31' });
  const res = await agent.get('/api/inventory/alerts');
  expect(res.status).toBe(200);
  const names = (k: string) => res.body[k].map((x: { medicine: { name: string } }) => x.medicine.name);
  expect(names('lowStock')).toEqual(['Low']);
  expect(names('expiringSoon')).toEqual(['Soon']);
  expect(names('expired')).toEqual(['Old']);
});

test('PATCH writes audit with changed fields; restock on inactive medicine → 409', async () => {
  const { agent } = await staffAgent();
  const med = await createMedicine(agent);
  const res = await agent.patch(`/api/medicines/${med._id}`).send({ lowStockThreshold: 50, active: false });
  expect(res.status).toBe(200);
  const entry = await AuditLog.findOne({ entityType: 'medicine', entityId: med._id, action: 'update' });
  expect(entry!.changes).toEqual({ lowStockThreshold: { from: 20, to: 50 }, active: { from: true, to: false } });
  const restock = await agent.post(`/api/medicines/${med._id}/restock`).send({ quantity: 5, expiryDate: '2027-06-30' });
  expect(restock.status).toBe(409);
  expect(await StockBatch.countDocuments()).toBe(0);
  expect((await agent.get('/api/medicines')).body.medicines).toHaveLength(0);
  expect((await agent.get('/api/medicines?includeInactive=true')).body.medicines).toHaveLength(1);
});

test('search by name, case-insensitive and regex-safe', async () => {
  const { agent } = await staffAgent();
  await createMedicine(agent);
  await createMedicine(agent, { name: 'Ibuprofen', strength: '400 mg' });
  expect((await agent.get('/api/medicines?q=para')).body.medicines.map((m: { name: string }) => m.name)).toEqual(['Paracetamol']);
  expect((await agent.get('/api/medicines?q=(')).status).toBe(200);
});

test('student gets 403 on every /api/medicines and /api/inventory route', async () => {
  const { user, password } = await createStudentWithAccount();
  const agent = await loginAs(user, password);
  const med = await Medicine.create(paracetamol);
  expect((await agent.get('/api/medicines')).status).toBe(403);
  expect((await agent.post('/api/medicines').send(paracetamol)).status).toBe(403);
  expect((await agent.get(`/api/medicines/${med._id}`)).status).toBe(403);
  expect((await agent.patch(`/api/medicines/${med._id}`).send({ active: false })).status).toBe(403);
  expect((await agent.post(`/api/medicines/${med._id}/restock`).send({ quantity: 1, expiryDate: '2027-01-01' })).status).toBe(403);
  expect((await agent.post(`/api/medicines/${med._id}/adjust`).send({})).status).toBe(403);
  expect((await agent.get('/api/inventory/alerts')).status).toBe(403);
});

test('once a medicine has stock history, strength, form and unit are locked (409); name and threshold still editable', async () => {
  const { agent } = await staffAgent();
  const med = await createMedicine(agent);
  expect((await agent.patch(`/api/medicines/${med._id}`).send({ strength: '250 mg' })).status).toBe(200); // no history yet
  await agent.post(`/api/medicines/${med._id}/restock`).send({ quantity: 5, expiryDate: '2027-06-30' });
  for (const change of [{ strength: '500 mg' }, { form: 'capsule' }, { unit: 'box' }]) {
    const res = await agent.patch(`/api/medicines/${med._id}`).send(change);
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('MEDICINE_IN_USE');
  }
  expect((await Medicine.findById(med._id))!.strength).toBe('250 mg');
  expect((await agent.patch(`/api/medicines/${med._id}`).send({ name: 'Paracetamol (Biogesic)', lowStockThreshold: 10, strength: '250 mg' })).status).toBe(200);
});
