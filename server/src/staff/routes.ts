import { Router } from 'express';
import { requireAuth, requireStaff } from '../auth/middleware.js';

// Placeholder until Task 4.
export const staffRouter = Router();
staffRouter.use(requireAuth, requireStaff);
staffRouter.get('/', (_req, res) => {
  res.json({ staff: [] });
});
