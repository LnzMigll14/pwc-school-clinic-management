import { z } from 'zod';

const env = z
  .object({
    MONGODB_URI: z.string().optional(),
    JWT_SECRET: z.string().min(32, 'JWT_SECRET must be at least 32 characters'),
    PORT: z.coerce.number().int().default(3000),
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  })
  .parse(process.env);

export const config = {
  mongodbUri: env.MONGODB_URI ?? '',
  jwtSecret: env.JWT_SECRET,
  port: env.PORT,
  nodeEnv: env.NODE_ENV,
  isProd: env.NODE_ENV === 'production',
  isTest: env.NODE_ENV === 'test',
};
