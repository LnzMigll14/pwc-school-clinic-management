// Dev only: run the API against a throwaway in-memory MongoDB filled with demo data.
// No Atlas needed. Everything is lost when this process stops.
import { randomBytes } from 'node:crypto';
import { MongoMemoryReplSet } from 'mongodb-memory-server';

process.env.NODE_ENV ??= 'development';
process.env.JWT_SECRET ??= randomBytes(32).toString('hex');

const password = process.env.SEED_PASSWORD || 'ClinicDemo123!';
const replSet = await MongoMemoryReplSet.create({ replSet: { count: 1 } });

const { config } = await import('../config.js');
const { connectDb } = await import('../db.js');
const { createApp } = await import('../app.js');
const { seed } = await import('../seed/seed.js');

await connectDb(replSet.getUri('pwc-clinic-dev'));
const summary = await seed({ password });
const worst = process.argv.includes('--worst');
if (worst) {
  const { addWorstCase } = await import('./worstCase.js');
  const { hashPassword } = await import('../auth/password.js');
  await addWorstCase(await hashPassword(password));
}

const server = createApp().listen(config.port, () => {
  console.log(`\nAPI on http://localhost:${config.port}  (in-memory database: data resets when this stops)`);
  console.log(`Seeded ${summary.students} students, ${summary.visits} visits.${worst ? ' Plus worst-case data (dev:worst).' : ''}`);
  console.log(`  Staff login:   ${summary.demo.staffEmail} / ${password}`);
  console.log(`  Student login: ${summary.demo.studentNumber} / ${password}\n`);
});

const stop = async () => {
  server.close();
  await replSet.stop();
  process.exit(0);
};
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
