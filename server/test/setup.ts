import mongoose from 'mongoose';
import { inject } from 'vitest';
import { connectDb } from '../src/db.js';

beforeAll(async () => {
  if (mongoose.connection.readyState !== 1) await connectDb(inject('mongoUri'));
  await Promise.all(Object.values(mongoose.models).map((m) => m.init()));
});

afterEach(async () => {
  const collections = await mongoose.connection.db!.collections();
  await Promise.all(collections.map((c) => c.deleteMany({})));
});

afterAll(async () => {
  await mongoose.disconnect();
});
