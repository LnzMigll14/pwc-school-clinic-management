import { Router } from 'express';
import { isValidObjectId } from 'mongoose';
import { z } from 'zod';
import { requireAuth, requireStaff } from '../auth/middleware.js';
import { parseQuery } from '../lib/validate.js';
import { AUDIT_ENTITY_TYPES, AuditLog } from './model.js';

export const auditRouter = Router();
auditRouter.use(requireAuth, requireStaff);

auditRouter.get('/', async (req, res) => {
  const { entityType, entityId } = parseQuery(
    z.object({ entityType: z.enum(AUDIT_ENTITY_TYPES), entityId: z.string().refine(isValidObjectId, 'Invalid id') }),
    req.query,
  );
  const entries = await AuditLog.find({ entityType, entityId }).sort({ at: -1, _id: -1 }).populate('actor', 'name title');
  res.json({ entries });
});
