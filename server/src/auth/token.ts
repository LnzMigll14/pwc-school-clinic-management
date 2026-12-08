import jwt from 'jsonwebtoken';
import { config } from '../config.js';

export const SESSION_MS = 8 * 60 * 60 * 1000;

export const signToken = (userId: string, version: number): string =>
  jwt.sign({ sub: userId, v: version }, config.jwtSecret, { expiresIn: SESSION_MS / 1000 });

export function verifyToken(token: string): { sub: string; v: number } | null {
  try {
    const payload = jwt.verify(token, config.jwtSecret);
    return typeof payload === 'object' && typeof payload.sub === 'string' ? { sub: payload.sub, v: typeof payload.v === 'number' ? payload.v : 0 } : null;
  } catch {
    return null;
  }
}
