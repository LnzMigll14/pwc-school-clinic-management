import type { RequestHandler } from 'express';
import { User, type UserDoc } from '../users/model.js';
import { HttpError } from '../lib/errors.js';
import { verifyToken } from './token.js';

declare global {
  namespace Express {
    interface Request {
      user?: UserDoc;
    }
  }
}

const ALLOWED_BEFORE_PASSWORD_CHANGE = new Set(['/api/auth/me', '/api/auth/logout', '/api/auth/change-password']);

export const requireAuth: RequestHandler = async (req, _res, next) => {
  const payload = typeof req.cookies?.token === 'string' ? verifyToken(req.cookies.token) : null;
  const user = payload ? await User.findById(payload.sub) : null;
  if (!user || !user.active || user.tokenVersion !== payload!.v) throw new HttpError(401, 'UNAUTHENTICATED', 'Please log in');
  if (user.mustChangePassword && !ALLOWED_BEFORE_PASSWORD_CHANGE.has(req.originalUrl.split('?')[0])) {
    throw new HttpError(403, 'PASSWORD_CHANGE_REQUIRED', 'You must change your password first');
  }
  req.user = user;
  next();
};

const requireRole =
  (role: 'staff' | 'student'): RequestHandler =>
  (req, _res, next) => {
    if (req.user?.role !== role) throw new HttpError(403, 'FORBIDDEN', 'You do not have access to this');
    next();
  };

export const requireStaff = requireRole('staff');
export const requireStudent = requireRole('student');
