import mongoose, { type ClientSession } from 'mongoose';

export async function connectDb(uri: string): Promise<void> {
  await mongoose.connect(uri);
}

/** Runs fn in a transaction; retries on transient errors (needs a replica set). */
export async function withTransaction<T>(fn: (session: ClientSession) => Promise<T>): Promise<T> {
  const session = await mongoose.startSession();
  try {
    let result!: T;
    await session.withTransaction(async () => {
      result = await fn(session);
    });
    return result;
  } finally {
    await session.endSession();
  }
}
