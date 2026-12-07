// npm run seed -w server. Checks the guard before loading anything else.
if (process.env.ALLOW_SEED !== 'true') {
  console.error('Refusing to seed: this WIPES the database. Set ALLOW_SEED=true in .env to allow it.');
  process.exit(1);
}

const { default: mongoose } = await import('mongoose');
const { config } = await import('../config.js');
const { seed } = await import('./seed.js');

if (!config.mongodbUri) {
  console.error('MONGODB_URI is not set.');
  process.exit(1);
}
await mongoose.connect(config.mongodbUri);
try {
  console.log('Seeded:', await seed({ password: process.env.SEED_PASSWORD || 'ClinicDemo123!' }));
} finally {
  await mongoose.disconnect();
}
