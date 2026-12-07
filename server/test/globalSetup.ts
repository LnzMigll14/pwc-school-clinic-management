import { MongoMemoryReplSet } from 'mongodb-memory-server';

let replSet: MongoMemoryReplSet;

export async function setup({ provide }: { provide: (k: string, v: string) => void }) {
  replSet = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
  provide('mongoUri', replSet.getUri('pwc-clinic-test'));
}

export async function teardown() {
  await replSet?.stop();
}

declare module 'vitest' {
  export interface ProvidedContext {
    mongoUri: string;
  }
}
