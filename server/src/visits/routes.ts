import { isDeepStrictEqual } from 'node:util';
import { Router } from 'express';
import { isValidObjectId, type ClientSession, type Types } from 'mongoose';
import { z } from 'zod';
import { computeChanges, recordAudit } from '../audit/record.js';
import { withTransaction } from '../db.js';
import { applyMedicineChanges, returnAllocations, type Ctx, type VisitMedicine } from '../inventory/dispense.js';
import { Medicine } from '../inventory/model.js';
import { HttpError } from '../lib/errors.js';
import { LIMITS } from '../lib/limits.js';
import { startOfManilaMonth } from '../lib/manilaTime.js';
import { parseBody, parseQuery } from '../lib/validate.js';
import { Student } from '../students/model.js';
import { COMPLAINT_CATEGORIES, OUTCOMES, VISIT_STATUSES, VITAL_RANGES } from './constants.js';
import { Visit, type VisitDoc } from './model.js';

const vital = (key: keyof typeof VITAL_RANGES) => {
  const [min, max] = VITAL_RANGES[key];
  return z.number().min(min, `${key} must be between ${min} and ${max}`).max(max, `${key} must be between ${min} and ${max}`).optional();
};
const vitals = z
  .object({
    bpSystolic: vital('bpSystolic').refine((v) => v === undefined || Number.isInteger(v), 'Must be a whole number'),
    bpDiastolic: vital('bpDiastolic').refine((v) => v === undefined || Number.isInteger(v), 'Must be a whole number'),
    temperatureC: vital('temperatureC'),
    pulse: vital('pulse'),
    respiratoryRate: vital('respiratoryRate'),
  })
  .refine((v) => v.bpSystolic === undefined || v.bpDiastolic === undefined || v.bpDiastolic < v.bpSystolic, {
    message: 'Diastolic must be lower than systolic',
    path: ['bpDiastolic'],
  });

const optionalText = z.preprocess((v) => (v === '' || v === null ? undefined : v), z.string().trim().max(LIMITS.note).optional());
const editable = z.object({
  complaintCategory: z.enum(COMPLAINT_CATEGORIES),
  complaintText: z.string().trim().min(1).max(LIMITS.note),
  vitals: vitals.optional(),
  assessment: optionalText,
  treatment: optionalText,
  outcome: z.enum(OUTCOMES).optional(),
  referralNote: optionalText,
  medicines: z
    .array(z.object({ medicineId: z.string().refine(isValidObjectId, 'Invalid medicine id'), quantity: z.number().int('Must be a whole number').min(1).max(1000) }))
    .max(20)
    .optional(),
});
type MedicinesInput = z.infer<typeof editable>['medicines'];
// medicines are audited separately, without their batch allocations.
const AUDITED = Object.keys(editable.shape).filter((k) => k !== 'medicines');
const auditedMedicines = (ms: VisitMedicine[]) => ms.map((m) => ({ medicine: String(m.medicine), quantity: m.quantity }));
/** "Paracetamol 500 mg × 2", so the edit history stays readable even if the medicine is renamed later. */
async function medicineLines(ms: { medicine: string; quantity: number }[], session: ClientSession) {
  const names = new Map((await Medicine.find({ _id: { $in: ms.map((m) => m.medicine) } }, 'name strength').session(session).lean()).map((m) => [String(m._id), `${m.name} ${m.strength}`]));
  return ms.map((m) => `${names.get(m.medicine) ?? 'Unknown medicine'} × ${m.quantity}`);
}

function assertReferralNote(v: { outcome?: string | null; referralNote?: string | null }) {
  if (v.outcome === 'referred' && !v.referralNote) {
    throw new HttpError(400, 'VALIDATION_ERROR', 'A referral note is required when the outcome is Referred', [
      { path: 'referralNote', message: 'Required when outcome is referred' },
    ]);
  }
}

const POPULATE = [
  { path: 'student', select: 'studentNumber firstName lastName' },
  { path: 'handledBy', select: 'name title' },
  { path: 'voidedBy', select: 'name title' },
  { path: 'medicines.medicine', select: 'name strength form unit' },
];

async function findVisit(id: string): Promise<VisitDoc> {
  const visit = isValidObjectId(id) ? await Visit.findById(id) : null;
  if (!visit) throw new HttpError(404, 'NOT_FOUND', 'Visit not found');
  return visit;
}

type SaveOpts = {
  action: string;
  before: { status?: string | null } | null;
  medicines?: MedicinesInput;
  note?: string;
  /** Extra stock work inside the transaction, given the visit's medicines as currently stored. */
  inTransaction?: (stored: VisitMedicine[], ctx: Ctx) => Promise<void>;
};

/** Saves the visit, its stock changes and its audit entry atomically, then returns it populated for the response. */
async function saveWithAudit(visit: VisitDoc, actorId: Types.ObjectId, opts: SaveOpts) {
  await withTransaction(async (session) => {
    const ctx: Ctx = { visitId: visit._id, actorId, now: new Date(), session };
    let stored: VisitMedicine[] = [];
    if (opts.before) {
      // Re-read inside the transaction, so an edit racing a void can't dispense against a voided visit or return stock twice.
      const fresh = await Visit.findById(visit._id, 'status medicines').session(session).lean();
      if (!fresh || fresh.status !== opts.before.status) throw new HttpError(409, 'VISIT_CHANGED', 'Someone else just changed this visit. Reload and try again.');
      stored = fresh.medicines;
    }
    if (opts.medicines) {
      const next = opts.medicines.map((m) => ({ medicine: m.medicineId, quantity: m.quantity }));
      visit.set('medicines', await applyMedicineChanges(stored, next, ctx));
    }
    await opts.inTransaction?.(stored, ctx);
    await visit.save({ session });
    const changes = computeChanges(opts.before, visit.toObject(), AUDITED);
    const [from, to] = [auditedMedicines(stored), auditedMedicines(visit.medicines)];
    if (!isDeepStrictEqual(from, to)) changes.medicines = { from: opts.before ? await medicineLines(from, session) : null, to: await medicineLines(to, session) };
    await recordAudit({ actorId, action: opts.action, entityType: 'visit', entityId: visit._id, changes, note: opts.note }, session);
  });
  return visit.populate(POPULATE);
}

async function history(studentId: Types.ObjectId | string) {
  const visits = await Visit.find({ student: studentId }).sort({ timeIn: -1 }).populate(POPULATE.slice(1));
  const notVoided = { student: studentId, status: { $ne: 'voided' as const } };
  const [total, thisMonth] = await Promise.all([
    Visit.countDocuments(notVoided),
    Visit.countDocuments({ ...notVoided, timeIn: { $gte: startOfManilaMonth(new Date()) } }),
  ]);
  return { visits, counts: { total, thisMonth } };
}

/** Mounted at /api/visits behind requireAuth + requireStaff. */
export const visitsRouter = Router();

visitsRouter.get('/', async (req, res) => {
  const q = parseQuery(
    z.object({
      status: z.enum(VISIT_STATUSES).optional(),
      from: z.coerce.date().optional(),
      to: z.coerce.date().optional(),
      page: z.coerce.number().int().min(1).default(1),
    }),
    req.query,
  );
  const filter: Record<string, unknown> = {};
  if (q.status) filter.status = q.status;
  if (q.from || q.to) filter.timeIn = { ...(q.from && { $gte: q.from }), ...(q.to && { $lte: q.to }) };
  const [visits, total] = await Promise.all([
    Visit.find(filter).sort({ timeIn: -1 }).skip((q.page - 1) * 50).limit(50).populate(POPULATE),
    Visit.countDocuments(filter),
  ]);
  res.json({ visits, total });
});

visitsRouter.post('/', async (req, res) => {
  const body = parseBody(editable.extend({ studentId: z.string().refine(isValidObjectId, 'Invalid student id') }), req.body);
  assertReferralNote(body);
  if (!(await Student.exists({ _id: body.studentId }))) throw new HttpError(404, 'NOT_FOUND', 'Student not found');
  const { studentId, medicines, ...fields } = body;
  const now = new Date();
  const visit = new Visit({
    ...fields,
    student: studentId,
    handledBy: req.user!._id,
    timeIn: now,
    ...(fields.outcome && { timeOut: now, status: 'closed' }),
  });
  res.status(201).json({ visit: await saveWithAudit(visit, req.user!._id, { action: 'create', before: null, medicines }) });
});

visitsRouter.get('/:id', async (req, res) => {
  res.json({ visit: await (await findVisit(req.params.id)).populate(POPULATE) });
});

visitsRouter.patch('/:id', async (req, res) => {
  const body = parseBody(editable.partial(), req.body);
  const visit = await findVisit(req.params.id);
  if (visit.status === 'voided') throw new HttpError(409, 'VISIT_VOIDED', 'A voided visit cannot be edited');
  if (visit.status === 'open' && body.outcome) throw new HttpError(409, 'VISIT_OPEN', 'Close the visit to record its outcome');
  const before = visit.toObject();
  const { medicines, ...fields } = body;
  visit.set(fields);
  assertReferralNote(visit);
  res.json({ visit: await saveWithAudit(visit, req.user!._id, { action: 'update', before, medicines }) });
});

visitsRouter.post('/:id/close', async (req, res) => {
  const body = parseBody(z.object({ outcome: z.enum(OUTCOMES), referralNote: optionalText }), req.body);
  const visit = await findVisit(req.params.id);
  if (visit.status !== 'open') throw new HttpError(409, 'VISIT_NOT_OPEN', `This visit is already ${visit.status}`);
  const before = visit.toObject();
  visit.set({ ...body, timeOut: new Date(), status: 'closed' });
  assertReferralNote(visit);
  res.json({ visit: await saveWithAudit(visit, req.user!._id, { action: 'close', before }) });
});

visitsRouter.post('/:id/void', async (req, res) => {
  const { reason, medicineGiven } = parseBody(
    z.object({ reason: z.string().trim().min(3, 'Give a reason (at least 3 characters)').max(LIMITS.voidReason), medicineGiven: z.boolean().optional() }),
    req.body,
  );
  const visit = await findVisit(req.params.id);
  if (visit.status === 'voided') throw new HttpError(409, 'VISIT_VOIDED', 'This visit is already voided');
  const before = visit.toObject();
  visit.set({ status: 'voided', voidReason: reason, voidedAt: new Date(), voidedBy: req.user!._id });
  const note = visit.medicines.length && medicineGiven !== undefined ? `${reason} (medicine ${medicineGiven ? 'was given: stock stays deducted' : 'was not given: stock returned'})` : reason;
  const inTransaction = async (stored: VisitMedicine[], ctx: Ctx) => {
    if (!stored.length) return;
    if (medicineGiven === undefined) {
      throw new HttpError(400, 'MEDICINE_GIVEN_REQUIRED', 'Say whether the medicine was actually given', [{ path: 'medicineGiven', message: 'Required' }]);
    }
    if (!medicineGiven) for (const m of stored) await returnAllocations(m.medicine, m.allocations, ctx);
  };
  res.json({ visit: await saveWithAudit(visit, req.user!._id, { action: 'void', before, note, inTransaction }) });
});

/** Mounted at /api/students/:id/visits behind requireAuth + requireStaff. */
export const studentHistoryRouter = Router({ mergeParams: true });
studentHistoryRouter.get('/', async (req, res) => {
  const { id } = req.params as { id: string };
  if (!isValidObjectId(id) || !(await Student.exists({ _id: id }))) throw new HttpError(404, 'NOT_FOUND', 'Student not found');
  res.json(await history(id));
});

/** Mounted under /api/me behind requireAuth + requireStudent. */
export const visitsMeRouter = Router();
// A voided visit may have been entered for the wrong student: students see only that it was voided.
const VOIDED_HIDDEN = ['complaintText', 'vitals', 'assessment', 'treatment', 'referralNote', 'medicines', 'voidReason', 'voidedBy'];
visitsMeRouter.get('/visits', async (req, res) => {
  const { visits, counts } = await history(req.user!.student!);
  res.json({
    visits: visits.map((v) => {
      const o = v.toJSON() as Record<string, unknown>;
      if (v.status === 'voided') for (const k of VOIDED_HIDDEN) delete o[k];
      else o.medicines = v.medicines.map((m) => ({ medicine: m.medicine, quantity: m.quantity })); // batch allocations are staff-only
      return o;
    }),
    counts,
  });
});
