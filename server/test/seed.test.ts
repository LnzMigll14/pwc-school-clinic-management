import request from 'supertest';
import { createApp } from '../src/app.js';
import { mulberry32, seed } from '../src/seed/seed.js';
import { Student } from '../src/students/model.js';
import { User } from '../src/users/model.js';
import { Visit } from '../src/visits/model.js';

const NOW = new Date('2026-12-07T06:00:00Z'); // Monday 14:00 Manila
const opts = () => ({ now: NOW, random: mulberry32(42), password: 'SeedPass123!' });
const manila = (d: Date) => new Date(d.getTime() + 8 * 3600_000);

test('seed creates 4 staff, 120 students, and visits only on weekdays inside 07:30–17:00 Manila', async () => {
  const summary = await seed(opts());
  expect(summary.staff).toBe(4);
  expect(summary.students).toBe(120);
  expect(await User.countDocuments({ role: 'staff' })).toBe(4);
  expect(await User.countDocuments({ role: 'student' })).toBe(120);
  const visits = await Visit.find().lean();
  expect(visits.length).toBe(summary.visits);
  expect(visits.length).toBeGreaterThan(300);
  for (const v of visits) {
    const m = manila(v.timeIn);
    expect([1, 2, 3, 4, 5]).toContain(m.getUTCDay());
    const minutes = m.getUTCHours() * 60 + m.getUTCMinutes();
    expect(minutes).toBeGreaterThanOrEqual(450);
    expect(minutes).toBeLessThanOrEqual(1020);
    expect(v.timeIn.getTime()).toBeLessThanOrEqual(NOW.getTime());
  }
  const oldest = Math.min(...visits.map((v) => v.timeIn.getTime()));
  expect(NOW.getTime() - oldest).toBeGreaterThan(150 * 86400_000);
});

test('every seeded visit and student passes schema validation', async () => {
  await seed(opts());
  for (const v of await Visit.find()) await expect(v.validate()).resolves.toBeUndefined();
  for (const s of await Student.find()) await expect(s.validate()).resolves.toBeUndefined();
  const referredWithoutNote = await Visit.countDocuments({ outcome: 'referred', referralNote: { $in: [null, ''] } });
  expect(referredWithoutNote).toBe(0);
});

test('running seed twice leaves the same counts', async () => {
  const a = await seed(opts());
  const b = await seed(opts());
  expect(b).toEqual(a);
  expect(await Student.countDocuments()).toBe(120);
  expect(await Visit.countDocuments()).toBe(b.visits);
});

test('demo staff and demo student can log in with the seed password', async () => {
  const { demo } = await seed(opts());
  expect(demo).toEqual({ staffEmail: 'demo.staff@pwc-clinic.test', studentNumber: '2024-00001' });
  const staff = await request(createApp()).post('/api/auth/staff/login').send({ email: demo.staffEmail, password: 'SeedPass123!' });
  expect(staff.status).toBe(200);
  expect(staff.body.user.mustChangePassword).toBe(false);
  const student = await request(createApp()).post('/api/auth/student/login').send({ studentNumber: demo.studentNumber, password: 'SeedPass123!' });
  expect(student.status).toBe(200);
});

test('same random function gives same student numbers', async () => {
  await seed(opts());
  const first = (await Student.find().sort({ studentNumber: 1 }).lean()).map((s) => s.studentNumber);
  await seed(opts());
  const second = (await Student.find().sort({ studentNumber: 1 }).lean()).map((s) => s.studentNumber);
  expect(second).toEqual(first);
});

test('seed creates medicines with at least 2 low-stock, 2 expiring-soon, 1 expired', async () => {
  const { summarizeStock } = await import('../src/inventory/fefo.js');
  const { Medicine, StockBatch } = await import('../src/inventory/model.js');
  const summary = await seed(opts());
  const medicines = await Medicine.find().lean();
  expect(summary.medicines).toBe(medicines.length);
  expect(medicines.length).toBeGreaterThanOrEqual(15);
  const batches = await StockBatch.find().lean();
  const summaries = medicines.map((m) =>
    summarizeStock(
      batches.filter((b) => b.medicine.equals(m._id)).map((b) => ({ id: String(b._id), quantity: b.quantity, expiryDate: b.expiryDate, receivedAt: b.receivedAt })),
      m.lowStockThreshold,
      NOW,
    ),
  );
  expect(summaries.filter((s) => s.lowStock).length).toBeGreaterThanOrEqual(2);
  expect(summaries.filter((s) => s.expiringSoon).length).toBeGreaterThanOrEqual(2);
  expect(summaries.filter((s) => s.hasExpired).length).toBeGreaterThanOrEqual(1);
});

test('stock invariant holds for every batch, and seeded visits carry medicines', async () => {
  const { StockBatch, StockMovement } = await import('../src/inventory/model.js');
  await seed(opts());
  const movements = await StockMovement.find().lean();
  for (const b of await StockBatch.find().lean()) {
    const sum = movements.filter((m) => m.batch?.equals(b._id)).reduce((s, m) => s + m.quantity, 0);
    expect(b.quantity).toBe(sum);
    expect(b.quantity).toBeGreaterThanOrEqual(0);
  }
  const withMeds = await Visit.countDocuments({ status: { $ne: 'voided' }, 'medicines.0': { $exists: true } });
  const all = await Visit.countDocuments({ status: { $ne: 'voided' } });
  expect(withMeds / all).toBeGreaterThan(0.5);
  for (const v of await Visit.find({ 'medicines.0': { $exists: true } }).lean()) {
    for (const m of v.medicines) expect(m.allocations.reduce((s, a) => s + a.quantity, 0)).toBe(m.quantity);
  }
});

test('seeded dispenses never come from a batch expired, or not yet received, at the visit time', async () => {
  const { isExpired } = await import('../src/inventory/fefo.js');
  const { StockBatch } = await import('../src/inventory/model.js');
  await seed(opts());
  const batches = new Map((await StockBatch.find().lean()).map((b) => [String(b._id), b]));
  const students = new Map((await Student.find().lean()).map((s) => [String(s._id), s]));
  const { Medicine } = await import('../src/inventory/model.js');
  const names = new Map((await Medicine.find().lean()).map((m) => [String(m._id), m.name.toLowerCase()]));
  for (const v of await Visit.find({ 'medicines.0': { $exists: true } }).lean()) {
    for (const m of v.medicines) {
      for (const a of m.allocations) {
        const b = batches.get(String(a.batch))!;
        expect(isExpired(b.expiryDate, v.timeIn)).toBe(false);
        expect(b.receivedAt <= v.timeIn).toBe(true);
      }
      // Never seed a medicine the student is allergic to.
      const allergies = students.get(String(v.student))!.allergies.map((x) => x.toLowerCase());
      expect(allergies.some((x) => names.get(String(m.medicine))!.includes(x))).toBe(false);
    }
  }
});
