import { Router } from 'express';
import { isValidObjectId, type Types } from 'mongoose';
import { z } from 'zod';
import { requireAuth, requireStaff } from '../auth/middleware.js';
import { hashPassword } from '../auth/password.js';
import { generateTempPassword } from '../auth/tempPassword.js';
import { computeChanges, recordAudit } from '../audit/record.js';
import { withTransaction } from '../db.js';
import { HttpError } from '../lib/errors.js';
import { LIMITS } from '../lib/limits.js';
import { parseBody, parseQuery } from '../lib/validate.js';
import { User } from '../users/model.js';
import { Student } from './model.js';

const text = (max: number) => z.string().trim().min(1).max(max);
const optionalText = (max: number) => z.preprocess((v) => (v === '' || v === null ? undefined : v), z.string().trim().max(max).optional());
const list = z.array(z.string().trim().min(1).max(LIMITS.tag)).max(LIMITS.tags);

const studentBody = z.object({
  studentNumber: text(LIMITS.studentNumber),
  firstName: text(LIMITS.name),
  middleName: optionalText(LIMITS.name),
  lastName: text(LIMITS.name),
  sex: z.enum(['F', 'M']),
  birthDate: z.coerce.date().refine((d) => d < new Date(), 'Birth date must be in the past'),
  program: text(LIMITS.program),
  yearLevel: z.number().int().min(1).max(5),
  contactNumber: optionalText(LIMITS.phone),
  guardian: z.object({
    name: text(LIMITS.name),
    relationship: text(LIMITS.relationship),
    phone: text(LIMITS.phone),
    email: z.preprocess((v) => (v === '' || v === null ? undefined : v), z.email().trim().toLowerCase().max(LIMITS.email).optional()),
  }),
  allergies: list,
  conditions: list,
});
const AUDITED = Object.keys(studentBody.shape);
// Defaults only on create: in zod, a default inside partial() still fills missing keys and would wipe stored lists on PATCH.
const studentCreate = studentBody.extend({ allergies: list.default([]), conditions: list.default([]) });

const escapeRegex = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

async function findStudent(id: string) {
  const student = isValidObjectId(id) ? await Student.findById(id) : null;
  if (!student) throw new HttpError(404, 'NOT_FOUND', 'Student not found');
  return student;
}

async function findAccount(studentId: Types.ObjectId) {
  const user = await User.findOne({ role: 'student', student: studentId });
  if (!user) throw new HttpError(404, 'NOT_FOUND', 'Student account not found');
  return user;
}

export const studentsRouter = Router();
studentsRouter.use(requireAuth, requireStaff);

studentsRouter.get('/', async (req, res) => {
  const { q } = parseQuery(z.object({ q: z.string().trim().default('') }), req.query);
  if (!q) {
    res.json({ students: await Student.find().sort({ updatedAt: -1 }).limit(20) });
    return;
  }
  const e = escapeRegex(q);
  const wordStart = new RegExp(`(^|\\s)${e}`, 'i');
  const students = await Student.find({
    $or: [{ studentNumber: new RegExp(`^${e}`, 'i') }, { firstName: wordStart }, { lastName: wordStart }],
  })
    .sort({ lastName: 1, firstName: 1 })
    .limit(20);
  res.json({ students });
});

studentsRouter.post('/', async (req, res) => {
  const body = parseBody(studentCreate, req.body);
  const tempPassword = generateTempPassword();
  const passwordHash = await hashPassword(tempPassword);
  const result = await withTransaction(async (session) => {
    const [student] = await Student.create([body], { session });
    const [user] = await User.create(
      [
        {
          role: 'student',
          name: `${student.firstName} ${student.lastName}`,
          studentNumber: student.studentNumber,
          student: student._id,
          passwordHash,
          mustChangePassword: true,
        },
      ],
      { session },
    );
    await recordAudit(
      { actorId: req.user!._id, action: 'create', entityType: 'student', entityId: student._id, changes: computeChanges(null, student.toObject(), AUDITED) },
      session,
    );
    return { student, user };
  });
  res.status(201).json({ student: result.student, account: { user: result.user, tempPassword } });
});

studentsRouter.get('/:id', async (req, res) => {
  const student = await findStudent(req.params.id);
  const account = await User.findOne({ role: 'student', student: student._id });
  res.json({ student, account: { active: account?.active ?? false } });
});

studentsRouter.patch('/:id', async (req, res) => {
  const body = parseBody(studentBody.partial(), req.body);
  const student = await findStudent(req.params.id);
  const before = student.toObject();
  student.set(body);
  await withTransaction(async (session) => {
    await student.save({ session });
    if (body.studentNumber || body.firstName || body.lastName) {
      await User.updateOne(
        { role: 'student', student: student._id },
        { studentNumber: student.studentNumber, name: `${student.firstName} ${student.lastName}` },
        { session },
      );
    }
    await recordAudit(
      { actorId: req.user!._id, action: 'update', entityType: 'student', entityId: student._id, changes: computeChanges(before, student.toObject(), AUDITED) },
      session,
    );
  });
  res.json({ student });
});

studentsRouter.patch('/:id/account', async (req, res) => {
  const { active } = parseBody(z.object({ active: z.boolean() }), req.body);
  const student = await findStudent(req.params.id);
  const user = await findAccount(student._id);
  const before = user.toObject();
  user.active = active;
  await withTransaction(async (session) => {
    await user.save({ session });
    await recordAudit(
      {
        actorId: req.user!._id,
        action: active ? 'update' : 'deactivate',
        entityType: 'user',
        entityId: user._id,
        changes: computeChanges(before, user.toObject(), ['active']),
      },
      session,
    );
  });
  res.json({ account: { active: user.active } });
});

studentsRouter.post('/:id/reset-password', async (req, res) => {
  const student = await findStudent(req.params.id);
  const user = await findAccount(student._id);
  const tempPassword = generateTempPassword();
  user.passwordHash = await hashPassword(tempPassword);
  user.mustChangePassword = true;
  await withTransaction(async (session) => {
    await user.save({ session });
    await recordAudit({ actorId: req.user!._id, action: 'reset_password', entityType: 'user', entityId: user._id, changes: {} }, session);
  });
  res.json({ tempPassword });
});

/** Mounted under /api/me behind requireAuth + requireStudent. */
export const studentMeRouter = Router();
studentMeRouter.get('/profile', async (req, res) => {
  const student = await Student.findById(req.user!.student);
  if (!student) throw new HttpError(404, 'NOT_FOUND', 'Profile not found');
  res.json({ student });
});
