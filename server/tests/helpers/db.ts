import { AsyncLocalStorage } from 'node:async_hooks';

import { db, type Tx } from '@/prisma/db.js';

const ROLLBACK = Symbol('rollback');
const als = new AsyncLocalStorage<Tx>();

const client = db as {
  orm: typeof db.orm;
  transaction: typeof db.transaction;
};

const realTransaction = client.transaction.bind(client);
const realOrm = client.orm;
let patched = false;

export const installJoinedTransactions = () => {
  if (patched) return;
  patched = true;

  client.transaction = (async (fn, options) => {
    const existing = als.getStore();
    if (existing) return fn(existing);

    return realTransaction(async (tx) => {
      return als.run(tx, async () => {
        client.orm = tx.orm;
        try {
          return await fn(tx);
        } finally {
          client.orm = realOrm;
        }
      });
    }, options);
  }) as typeof db.transaction;
};

export const withRollback = async <T>(fn: (tx: Tx) => Promise<T>): Promise<T> => {
  installJoinedTransactions();
  let result!: T;
  try {
    await db.transaction(async (tx) => {
      result = await fn(tx);
      throw ROLLBACK;
    });
  } catch (error) {
    if (error !== ROLLBACK) throw error;
  }
  return result;
};

export const uniqueStamp = () =>
  `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;

export const sameUtcDay = (left: Date, right: Date) =>
  left.getUTCFullYear() === right.getUTCFullYear() &&
  left.getUTCMonth() === right.getUTCMonth() &&
  left.getUTCDate() === right.getUTCDate();

export { db };
