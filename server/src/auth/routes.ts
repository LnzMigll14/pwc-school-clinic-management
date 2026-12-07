import { Router, type Response } from 'express';
import { rateLimit } from 'express-rate-limit';
import { z } from 'zod';
import { config } from '../config.js';
import { HttpError } from '../lib/errors.js';
import { parseBody } from '../lib/validate.js';
import { User, type UserDoc } from '../users/model.js';
import { hashPassword, verifyPassword } from './password.js';
import { SESSION_MS, signToken } from './token.js';
import { requireAuth } from './middleware.js';

export const authRouter = Router();

const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  skip: () => config.isTest,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  handler: (_req, res) => {
    res.status(429).json({ error: { code: 'TOO_MANY_ATTEMPTS', message: 'Too many login attempts. Try again in 15 minutes.' } });
  },
});

// Compared against when the user doesn't exist, so response time doesn't reveal which accounts exist.
const DUMMY_HASH = hashPassword('dummy-password-for-timing');

async function finishLogin(res: Response, user: UserDoc | null, password: string) {
  const ok = await verifyPassword(password, user?.passwordHash ?? (await DUMMY_HASH));
  if (!user || !user.active || !ok) throw new HttpError(401, 'INVALID_CREDENTIALS', 'Incorrect login details');
  res.cookie('token', signToken(String(user._id)), {
    httpOnly: true,
    sameSite: 'lax',
    secure: config.isProd,
    maxAge: SESSION_MS,
    path: '/',
  });
  res.json({ user });
}

authRouter.post('/staff/login', loginLimiter, async (req, res) => {
  const { email, password } = parseBody(z.object({ email: z.string().trim().toLowerCase(), password: z.string() }), req.body);
  await finishLogin(res, await User.findOne({ role: 'staff', email }), password);
});

authRouter.post('/student/login', loginLimiter, async (req, res) => {
  const { studentNumber, password } = parseBody(z.object({ studentNumber: z.string().trim(), password: z.string() }), req.body);
  await finishLogin(res, await User.findOne({ role: 'student', studentNumber }), password);
});

authRouter.post('/logout', (_req, res) => {
  res.clearCookie('token', { path: '/' });
  res.status(204).end();
});

authRouter.get('/me', requireAuth, (req, res) => {
  res.json({ user: req.user });
});

authRouter.post('/change-password', requireAuth, async (req, res) => {
  const { currentPassword, newPassword } = parseBody(
    z.object({ currentPassword: z.string(), newPassword: z.string().min(8, 'New password must be at least 8 characters') }),
    req.body,
  );
  const user = req.user!;
  if (!(await verifyPassword(currentPassword, user.passwordHash))) {
    throw new HttpError(401, 'INVALID_CREDENTIALS', 'Current password is incorrect');
  }
  if (currentPassword === newPassword) {
    throw new HttpError(400, 'VALIDATION_ERROR', 'New password must be different from the current one');
  }
  user.passwordHash = await hashPassword(newPassword);
  user.mustChangePassword = false;
  await user.save();
  res.status(204).end();
});
