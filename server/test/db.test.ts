import mongoose from 'mongoose';
import { withTransaction } from '../src/db.js';
import { Student } from '../src/students/model.js';
import { studentInput } from './helpers.js';

test('a retried transaction still saves changes made before it started', async () => {
  const student = await Student.create(studentInput());
  student.set({ program: 'BS Nursing' });
  let attempts = 0;
  await withTransaction(async (session) => {
    await student.save({ session });
    if (++attempts === 1) throw new mongoose.mongo.MongoServerError({ message: 'simulated write conflict', errorLabels: ['TransientTransactionError'] });
  });
  expect(attempts).toBe(2);
  expect((await Student.findById(student._id))!.program).toBe('BS Nursing');
});
