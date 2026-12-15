import { AsyncLocalStorage } from 'node:async_hooks';

import { db, type Tx } from '@/prisma/db.js';

const ROLLBACK = Symbol('rollback');
const als = new AsyncLocalStorage<Tx>();

const client = db satisfies {
  orm: typeof db.orm;
  transaction: typeof db.transaction;
};

const realTransaction = client.transaction.bind(client);
const realOrm = client.orm;
let patched = false;
let activeRollbackTx: Tx | null = null;

export const setActiveRollbackTx = (tx: Tx | null) => {
  activeRollbackTx = tx;
};

export const getActiveRollbackTx = () => activeRollbackTx ?? als.getStore() ?? null;

export const runWithActiveTx = <T>(fn: () => T): T => {
  const tx = getActiveRollbackTx();
  if (!tx) return fn();
  return als.run(tx, fn);
};

export const installJoinedTransactions = () => {
  if (patched) return;
  patched = true;

  client.transaction = (async (fn, options) => {
    const existing = als.getStore() ?? activeRollbackTx;
    if (existing) return fn(existing);

    return realTransaction(async (tx) => {
      return als.run(tx, async () => {
        Reflect.set(client, 'orm', tx.orm);
        try {
          return await fn(tx);
        } finally {
          Reflect.set(client, 'orm', realOrm);
        }
      });
    }, options);
  }) satisfies typeof db.transaction;
};

export const withRollback = async <T>(fn: (tx: Tx) => Promise<T>): Promise<T> => {
  installJoinedTransactions();
  let result!: T;
  try {
    await db.transaction(async (tx) => {
      setActiveRollbackTx(tx);
      try {
        result = await fn(tx);
      } finally {
        setActiveRollbackTx(null);
      }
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
