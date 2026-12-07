import { randomBytes } from 'node:crypto';

/** 12-char random temporary password (URL-safe base64). */
export const generateTempPassword = (): string => randomBytes(9).toString('base64url');
