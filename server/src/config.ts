import { z } from 'zod';

const parsed = z
  .object({
    MONGODB_URI: z.string().optional(),
    JWT_SECRET: z.string().min(32, 'JWT_SECRET must be at least 32 characters'),
    PORT: z.coerce.number().int().default(3000),
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  })
  .safeParse(process.env);
if (!parsed.success) {
  const problems = parsed.error.issues.map((i) => `  ${i.path.join('.')}: ${i.message}`).join('\n');
  throw new Error(`Invalid environment variables (check your .env, see .env.example):\n${problems}`);
}
const env = parsed.data;

export const config = {
  mongodbUri: env.MONGODB_URI ?? '',
  jwtSecret: env.JWT_SECRET,
  port: env.PORT,
  nodeEnv: env.NODE_ENV,
  isProd: env.NODE_ENV === 'production',
  isTest: env.NODE_ENV === 'test',
};
