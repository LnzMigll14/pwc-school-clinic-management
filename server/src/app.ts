import express from 'express';
import cookieParser from 'cookie-parser';
import { errorHandler, notFound } from './lib/errors.js';
import { authRouter } from './auth/routes.js';
import { staffRouter } from './staff/routes.js';
import { auditRouter } from './audit/routes.js';
import { studentMeRouter, studentsRouter } from './students/routes.js';
import { requireAuth, requireStaff, requireStudent } from './auth/middleware.js';
import { studentHistoryRouter, visitsMeRouter, visitsRouter } from './visits/routes.js';
import { dashboardRouter } from './dashboard/routes.js';
import { inventoryRouter, medicinesRouter } from './inventory/routes.js';

export function createApp(): express.Express {
  const app = express();
  app.set('trust proxy', 1); // behind the host's proxy (Vercel); needed for rate limiting by client IP
  app.use(express.json({ limit: '100kb' }));
  app.use(cookieParser());

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  app.use('/api/auth', authRouter);
  app.use('/api/staff', staffRouter);
  app.use('/api/audit', auditRouter);
  app.use('/api/dashboard', requireAuth, requireStaff, dashboardRouter);
  app.use('/api/visits', requireAuth, requireStaff, visitsRouter);
  app.use('/api/students/:id/visits', requireAuth, requireStaff, studentHistoryRouter);
  app.use('/api/students', studentsRouter);
  app.use('/api/medicines', requireAuth, requireStaff, medicinesRouter);
  app.use('/api/inventory', requireAuth, requireStaff, inventoryRouter);
  app.use('/api/me', requireAuth, requireStudent, studentMeRouter, visitsMeRouter);

  app.use(notFound);
  app.use(errorHandler);
  return app;
}
