import mongoose, { type ClientSession } from 'mongoose';

export async function connectDb(uri: string): Promise<void> {
  await mongoose.connect(uri);
}

/**
 * Runs fn in a transaction; retries on transient errors (needs a replica set).
 * Mongoose's own transaction() resets document change-tracking between retries; the driver's doesn't, so a retried save would write nothing.
 */
export async function withTransaction<T>(fn: (session: ClientSession) => Promise<T>): Promise<T> {
  let result!: T;
  await mongoose.connection.transaction(async (session) => {
    result = await fn(session);
  });
  return result;
}
