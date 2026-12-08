import type { ClientSession, Types } from 'mongoose';
import { HttpError } from '../lib/errors.js';
import { allocateFefo, InsufficientStockError, type Allocation } from './fefo.js';
import { Medicine, StockBatch, StockMovement } from './model.js';

export type Ctx = { visitId: Types.ObjectId; actorId: Types.ObjectId; now: Date; session: ClientSession };
type Alloc = { batch: Types.ObjectId | string; quantity: number };
export type VisitMedicine = { medicine: Types.ObjectId | string; quantity: number; allocations: Alloc[] };

const insufficient = (details: object, message = 'Not enough stock') => new HttpError(409, 'INSUFFICIENT_STOCK', message, details);

/** Takes `quantity` units earliest-expiry first and logs a dispense movement per batch. */
export async function dispense(medicineId: Types.ObjectId | string, quantity: number, ctx: Ctx): Promise<Allocation[]> {
  const { session } = ctx;
  const medicine = await Medicine.findById(medicineId).session(session);
  if (!medicine) throw new HttpError(404, 'NOT_FOUND', 'Medicine not found');
  const label = `${medicine.name} ${medicine.strength}`;
  if (!medicine.active) throw new HttpError(409, 'MEDICINE_INACTIVE', `${label} is no longer stocked`);
  const batches = await StockBatch.find({ medicine: medicine._id, quantity: { $gt: 0 } }).session(session).lean();
  let allocations: Allocation[];
  try {
    allocations = allocateFefo(
      batches.map((b) => ({ id: String(b._id), quantity: b.quantity, expiryDate: b.expiryDate, receivedAt: b.receivedAt })),
      quantity,
      ctx.now,
    );
  } catch (e) {
    if (!(e instanceof InsufficientStockError)) throw e;
    const expired = e.expired ? ` (${e.expired} more expired)` : '';
    throw insufficient({ medicineId: String(medicine._id), requested: e.requested, onHand: e.onHand, expired: e.expired }, `Not enough ${label}: ${e.onHand} on hand${expired}`);
  }
  for (const a of allocations) {
    // The guard makes check-and-take one atomic step; a concurrent dispense that got there first makes this match nothing.
    const r = await StockBatch.updateOne({ _id: a.batchId, quantity: { $gte: a.quantity } }, { $inc: { quantity: -a.quantity } }, { session });
    if (r.modifiedCount === 0) throw insufficient({ medicineId: String(medicine._id), requested: quantity }, `Not enough ${label}: someone just used it`);
  }
  await StockMovement.create(
    allocations.map((a) => ({ medicine: medicine._id, batch: a.batchId, type: 'dispense', quantity: -a.quantity, visit: ctx.visitId, actor: ctx.actorId, at: ctx.now })),
    { session, ordered: true },
  );
  return allocations;
}

/** Puts units back into the batches they came from, with a return movement each. */
export async function returnAllocations(medicineId: Types.ObjectId | string, allocations: Alloc[], ctx: Ctx): Promise<void> {
  if (!allocations.length) return;
  for (const a of allocations) await StockBatch.updateOne({ _id: a.batch }, { $inc: { quantity: a.quantity } }, { session: ctx.session });
  await StockMovement.create(
    allocations.map((a) => ({ medicine: medicineId, batch: a.batch, type: 'return', quantity: a.quantity, visit: ctx.visitId, actor: ctx.actorId, at: ctx.now })),
    { session: ctx.session, ordered: true },
  );
}

/** Moves a visit's medicines from `prev` to `next` with compensating stock movements; returns the new list. */
export async function applyMedicineChanges(prev: VisitMedicine[], next: { medicine: string; quantity: number }[], ctx: Ctx): Promise<VisitMedicine[]> {
  const ids = next.map((n) => n.medicine);
  if (new Set(ids).size !== ids.length) {
    throw new HttpError(400, 'VALIDATION_ERROR', 'Each medicine can be listed only once', [{ path: 'medicines', message: 'Listed twice' }]);
  }
  const prevOf = (id: string) => prev.find((p) => String(p.medicine) === id);

  for (const p of prev) if (!ids.includes(String(p.medicine))) await returnAllocations(p.medicine, p.allocations, ctx);

  const result: VisitMedicine[] = [];
  for (const n of next) {
    const p = prevOf(n.medicine);
    let allocations: Alloc[] = (p?.allocations ?? []).map((a) => ({ batch: a.batch, quantity: a.quantity }));
    const delta = n.quantity - (p?.quantity ?? 0);
    if (delta > 0) {
      for (const a of await dispense(n.medicine, delta, ctx)) {
        const same = allocations.find((x) => String(x.batch) === a.batchId);
        if (same) same.quantity += a.quantity;
        else allocations.push({ batch: a.batchId, quantity: a.quantity });
      }
    } else if (delta < 0) {
      // Give back the latest-expiring units first, so the soonest-expiring ones stay dispensed.
      const expiry = new Map(
        (await StockBatch.find({ _id: { $in: allocations.map((a) => a.batch) } }, 'expiryDate').session(ctx.session).lean()).map((b) => [String(b._id), b.expiryDate.getTime()]),
      );
      const order = [...allocations].sort((a, b) => (expiry.get(String(b.batch)) ?? 0) - (expiry.get(String(a.batch)) ?? 0));
      let left = -delta;
      const returned: Alloc[] = [];
      for (const a of order) {
        if (left === 0) break;
        const take = Math.min(left, a.quantity);
        returned.push({ batch: a.batch, quantity: take });
        a.quantity -= take;
        left -= take;
      }
      await returnAllocations(n.medicine, returned, ctx);
      allocations = allocations.filter((a) => a.quantity > 0);
    }
    result.push({ medicine: n.medicine, quantity: n.quantity, allocations });
  }
  return result;
}
