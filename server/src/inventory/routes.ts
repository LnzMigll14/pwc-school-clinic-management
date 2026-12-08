import { Router } from 'express';
import { isValidObjectId, type Types } from 'mongoose';
import { z } from 'zod';
import { computeChanges, recordAudit } from '../audit/record.js';
import { withTransaction } from '../db.js';
import { HttpError } from '../lib/errors.js';
import { LIMITS } from '../lib/limits.js';
import { startOfManilaDay } from '../lib/manilaTime.js';
import { parseBody, parseQuery } from '../lib/validate.js';
import { isExpired, summarizeStock, type BatchView } from './fefo.js';
import { MEDICINE_FORMS, Medicine, StockBatch, StockMovement } from './model.js';

const text = (max: number) => z.string().trim().min(1).max(max);
const medicineBody = z.object({
  name: text(LIMITS.name),
  strength: text(LIMITS.strength),
  form: z.enum(MEDICINE_FORMS),
  unit: text(LIMITS.unit),
  lowStockThreshold: z.number().int().min(0).max(LIMITS.quantity),
  active: z.boolean().optional(),
});
const AUDITED = Object.keys(medicineBody.shape);

/** 'YYYY-MM-DD' (a Manila calendar day) → that day's Manila midnight, or null if it isn't a real date. */
function manilaDate(s: string): Date | null {
  const d = new Date(`${s}T00:00:00+08:00`);
  return Number.isNaN(d.getTime()) || new Date(d.getTime() + 8 * 3_600_000).toISOString().slice(0, 10) !== s ? null : d;
}
const expiryDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD')
  .refine((s) => manilaDate(s) !== null, 'Not a real date')
  .refine((s) => manilaDate(s)! >= startOfManilaDay(new Date()), 'This batch has already expired');
const quantity = z.number().int('Must be a whole number').min(1, 'Must be at least 1').max(LIMITS.quantity);

const view = (b: { _id: Types.ObjectId; quantity: number; expiryDate: Date; receivedAt: Date }): BatchView => ({
  id: String(b._id),
  quantity: b.quantity,
  expiryDate: b.expiryDate,
  receivedAt: b.receivedAt,
});

async function findMedicine(id: string) {
  const medicine = isValidObjectId(id) ? await Medicine.findById(id) : null;
  if (!medicine) throw new HttpError(404, 'NOT_FOUND', 'Medicine not found');
  return medicine;
}

/** Each medicine with its stock summary, from one batch query. */
async function withSummaries<M extends { _id: Types.ObjectId; lowStockThreshold: number; toJSON(): object }>(medicines: M[]) {
  const batches = await StockBatch.find({ medicine: { $in: medicines.map((m) => m._id) }, quantity: { $gt: 0 } }).lean();
  const now = new Date();
  return medicines.map((m) => ({
    medicine: m,
    summary: summarizeStock(batches.filter((b) => b.medicine.equals(m._id)).map(view), m.lowStockThreshold, now),
  }));
}

const escapeRegex = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Mounted at /api/medicines behind requireAuth + requireStaff. */
export const medicinesRouter = Router();

medicinesRouter.get('/', async (req, res) => {
  const { q, includeInactive } = parseQuery(z.object({ q: z.string().trim().default(''), includeInactive: z.enum(['true', 'false']).default('false') }), req.query);
  const filter: Record<string, unknown> = {};
  if (includeInactive !== 'true') filter.active = true;
  if (q) filter.name = new RegExp(escapeRegex(q), 'i');
  const medicines = await Medicine.find(filter).collation({ locale: 'en' }).sort({ name: 1, strength: 1 });
  res.json({ medicines: (await withSummaries(medicines)).map(({ medicine, summary }) => ({ ...medicine.toJSON(), ...summary })) });
});

medicinesRouter.post('/', async (req, res) => {
  const body = parseBody(medicineBody, req.body);
  const medicine = await withTransaction(async (session) => {
    const [created] = await Medicine.create([body], { session });
    await recordAudit(
      { actorId: req.user!._id, action: 'create', entityType: 'medicine', entityId: created._id, changes: computeChanges(null, created.toObject(), AUDITED) },
      session,
    );
    return created;
  });
  res.status(201).json({ medicine });
});

medicinesRouter.get('/:id', async (req, res) => {
  const medicine = await findMedicine(req.params.id);
  const now = new Date();
  const [batches, movements] = await Promise.all([
    StockBatch.find({ medicine: medicine._id, quantity: { $gt: 0 } }).sort({ expiryDate: 1, receivedAt: 1 }),
    StockMovement.find({ medicine: medicine._id }).sort({ at: -1, _id: -1 }).limit(50).populate('actor', 'name title').populate('visit', 'student'),
  ]);
  res.json({
    medicine,
    summary: summarizeStock(batches.map(view), medicine.lowStockThreshold, now),
    batches: batches.map((b) => ({ ...b.toJSON(), expired: isExpired(b.expiryDate, now) })),
    movements,
  });
});

medicinesRouter.patch('/:id', async (req, res) => {
  const body = parseBody(medicineBody.partial(), req.body);
  const medicine = await findMedicine(req.params.id);
  const before = medicine.toObject();
  const doseChanged = (['strength', 'form', 'unit'] as const).some((k) => body[k] !== undefined && body[k] !== medicine[k]);
  // Visits show the medicine live, so changing the dose would rewrite every past visit and the stock already on the shelf.
  if (doseChanged && (await StockMovement.exists({ medicine: medicine._id })))
    throw new HttpError(409, 'MEDICINE_IN_USE', "This medicine already has stock or visits, so its strength, form and unit can't change. Add it as a new medicine instead.");
  medicine.set(body);
  await withTransaction(async (session) => {
    await medicine.save({ session });
    await recordAudit(
      { actorId: req.user!._id, action: 'update', entityType: 'medicine', entityId: medicine._id, changes: computeChanges(before, medicine.toObject(), AUDITED) },
      session,
    );
  });
  res.json({ medicine });
});

medicinesRouter.post('/:id/restock', async (req, res) => {
  const body = parseBody(z.object({ quantity, expiryDate, batchNo: z.preprocess((v) => (v === '' || v === null ? undefined : v), z.string().trim().max(LIMITS.batchNo).optional()) }), req.body);
  const medicine = await findMedicine(req.params.id);
  if (!medicine.active) throw new HttpError(409, 'MEDICINE_INACTIVE', 'This medicine is no longer stocked. Reactivate it first.');
  const batch = await withTransaction(async (session) => {
    const [created] = await StockBatch.create(
      [{ medicine: medicine._id, batchNo: body.batchNo, initialQuantity: body.quantity, quantity: body.quantity, expiryDate: manilaDate(body.expiryDate)! }],
      { session },
    );
    await StockMovement.create([{ medicine: medicine._id, batch: created._id, type: 'restock', quantity: body.quantity, actor: req.user!._id }], { session });
    return created;
  });
  res.status(201).json({ batch });
});

medicinesRouter.post('/:id/adjust', async (req, res) => {
  const body = parseBody(
    z.object({
      batchId: z.string().refine(isValidObjectId, 'Invalid batch id'),
      quantity: z.number().int('Must be a whole number').min(-LIMITS.quantity).max(LIMITS.quantity).refine((n) => n !== 0, 'Cannot be zero'),
      reason: z.string().trim().min(3, 'Give a reason (at least 3 characters)').max(LIMITS.reason),
    }),
    req.body,
  );
  const medicine = await findMedicine(req.params.id);
  const batch = await withTransaction(async (session) => {
    const match = { _id: body.batchId, medicine: medicine._id };
    // The quantity guard makes the check and the write one atomic step, so stock can't go below zero.
    const result = await StockBatch.updateOne({ ...match, ...(body.quantity < 0 && { quantity: { $gte: -body.quantity } }) }, { $inc: { quantity: body.quantity } }, { session });
    if (result.modifiedCount === 0) {
      if (!(await StockBatch.exists(match).session(session))) throw new HttpError(404, 'NOT_FOUND', 'Batch not found for this medicine');
      throw new HttpError(409, 'INSUFFICIENT_STOCK', 'That would take this batch below zero');
    }
    await StockMovement.create([{ medicine: medicine._id, batch: body.batchId, type: 'adjustment', quantity: body.quantity, reason: body.reason, actor: req.user!._id }], { session });
    return StockBatch.findById(body.batchId).session(session);
  });
  res.json({ batch });
});

/** Mounted at /api/inventory behind requireAuth + requireStaff. */
export const inventoryRouter = Router();

inventoryRouter.get('/alerts', async (_req, res) => {
  const all = await withSummaries(await Medicine.find({ active: true }).collation({ locale: 'en' }).sort({ name: 1, strength: 1 }));
  res.json({
    lowStock: all.filter((x) => x.summary.lowStock),
    expiringSoon: all.filter((x) => x.summary.expiringSoon),
    expired: all.filter((x) => x.summary.hasExpired),
  });
});
