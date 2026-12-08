import { Router } from 'express';
import { isValidObjectId } from 'mongoose';
import { z } from 'zod';
import { requireAuth, requireStaff } from '../auth/middleware.js';
import { hashPassword } from '../auth/password.js';
import { generateTempPassword } from '../auth/tempPassword.js';
import { computeChanges, recordAudit } from '../audit/record.js';
import { withTransaction } from '../db.js';
import { HttpError } from '../lib/errors.js';
import { parseBody } from '../lib/validate.js';
import { STAFF_TITLES, User } from '../users/model.js';
import { LIMITS } from '../lib/limits.js';

export const staffRouter = Router();
staffRouter.use(requireAuth, requireStaff);

const AUDITED = ['name', 'title', 'email', 'active'];

async function findStaff(id: string) {
  const user = isValidObjectId(id) ? await User.findOne({ _id: id, role: 'staff' }) : null;
  if (!user) throw new HttpError(404, 'NOT_FOUND', 'Staff member not found');
  return user;
}

staffRouter.get('/', async (_req, res) => {
  res.json({ staff: await User.find({ role: 'staff' }).sort({ name: 1 }) });
});

staffRouter.post('/', async (req, res) => {
  const body = parseBody(
    z.object({ name: z.string().trim().min(1).max(LIMITS.name), title: z.enum(STAFF_TITLES), email: z.email().trim().toLowerCase().max(LIMITS.email) }),
    req.body,
  );
  const tempPassword = generateTempPassword();
  const passwordHash = await hashPassword(tempPassword);
  const user = await withTransaction(async (session) => {
    const [created] = await User.create([{ ...body, role: 'staff', passwordHash, mustChangePassword: true }], { session });
    await recordAudit(
      { actorId: req.user!._id, action: 'create', entityType: 'user', entityId: created._id, changes: computeChanges(null, created.toObject(), AUDITED) },
      session,
    );
    return created;
  });
  res.status(201).json({ user, tempPassword });
});

staffRouter.patch('/:id', async (req, res) => {
  const body = parseBody(
    z.object({ name: z.string().trim().min(1).max(LIMITS.name).optional(), title: z.enum(STAFF_TITLES).optional(), active: z.boolean().optional() }),
    req.body,
  );
  const user = await findStaff(req.params.id);
  if (body.active === false && user._id.equals(req.user!._id)) {
    throw new HttpError(409, 'CANNOT_DEACTIVATE_SELF', 'You cannot deactivate your own account');
  }
  const before = user.toObject();
  user.set(body);
  await withTransaction(async (session) => {
    await user.save({ session });
    await recordAudit(
      {
        actorId: req.user!._id,
        action: before.active && body.active === false ? 'deactivate' : 'update',
        entityType: 'user',
        entityId: user._id,
        changes: computeChanges(before, user.toObject(), AUDITED),
      },
      session,
    );
  });
  res.json({ user });
});

staffRouter.post('/:id/reset-password', async (req, res) => {
  const user = await findStaff(req.params.id);
  const tempPassword = generateTempPassword();
  user.passwordHash = await hashPassword(tempPassword);
  user.mustChangePassword = true;
  await withTransaction(async (session) => {
    await user.save({ session });
    await recordAudit({ actorId: req.user!._id, action: 'reset_password', entityType: 'user', entityId: user._id, changes: {} }, session);
  });
  res.json({ tempPassword });
});
