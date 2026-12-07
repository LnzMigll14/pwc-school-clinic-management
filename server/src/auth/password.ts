import bcrypt from 'bcryptjs';
import { config } from '../config.js';

const COST = config.isTest ? 4 : 12;

export const hashPassword = (plain: string): Promise<string> => bcrypt.hash(plain, COST);
export const verifyPassword = (plain: string, hash: string): Promise<boolean> => bcrypt.compare(plain, hash);
