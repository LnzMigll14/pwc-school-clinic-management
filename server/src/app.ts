import express from 'express';
import cookieParser from 'cookie-parser';
import { errorHandler, notFound } from './lib/errors.js';
import { authRouter } from './auth/routes.js';
import { staffRouter } from './staff/routes.js';
import { auditRouter } from './audit/routes.js';

export function createApp(): express.Express {
  const app = express();
  app.set('trust proxy', 1); // behind Render's proxy; needed for rate limiting by client IP
  app.use(express.json({ limit: '100kb' }));
  app.use(cookieParser());

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  app.use('/api/auth', authRouter);
  app.use('/api/staff', staffRouter);
  app.use('/api/audit', auditRouter);

  app.use(notFound);
  app.use(errorHandler);
  return app;
}
