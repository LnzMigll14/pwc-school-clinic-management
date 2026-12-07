import jwt from 'jsonwebtoken';
import { config } from '../config.js';

export const SESSION_MS = 8 * 60 * 60 * 1000;

export const signToken = (userId: string): string =>
  jwt.sign({ sub: userId }, config.jwtSecret, { expiresIn: SESSION_MS / 1000 });

export function verifyToken(token: string): { sub: string } | null {
  try {
    const payload = jwt.verify(token, config.jwtSecret);
    return typeof payload === 'object' && typeof payload.sub === 'string' ? { sub: payload.sub } : null;
  } catch {
    return null;
  }
}
