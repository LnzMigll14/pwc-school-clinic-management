import type { z } from 'zod';
import { HttpError } from './errors.js';

function parse<T>(schema: z.ZodType<T>, data: unknown, what: string): T {
  const result = schema.safeParse(data);
  if (!result.success) {
    const details = result.error.issues.map((i) => ({ path: i.path.join('.'), message: i.message }));
    throw new HttpError(400, 'VALIDATION_ERROR', `Invalid ${what}: ${details.map((d) => d.path || d.message).join(', ')}`, details);
  }
  return result.data;
}

export const parseBody = <T>(schema: z.ZodType<T>, body: unknown): T => parse(schema, body ?? {}, 'request body');
export const parseQuery = <T>(schema: z.ZodType<T>, query: unknown): T => parse(schema, query, 'query');
